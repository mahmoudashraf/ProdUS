package com.produs.review;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.server.ResponseStatusException;

import java.net.URLEncoder;
import java.security.SecureRandom;
import java.time.Instant;
import java.util.*;

import static com.produs.review.ReviewJson.*;
import static java.nio.charset.StandardCharsets.UTF_8;

@Service
class ReviewGitHubLinks {
    private final JdbcTemplate db;
    private final TransactionTemplate tx;
    private final ReviewProperties config;
    final ReviewGitHubApp app;
    final ReviewGitHubClient github;

    @Autowired
    ReviewGitHubLinks(JdbcTemplate db, TransactionTemplate tx, ReviewProperties config) {
        this(db,tx,config,config.getGithubCredentialsFile() == null ? null :
                ReviewGitHubApp.load(config.getGithubCredentialsFile()), null);
    }

    ReviewGitHubLinks(JdbcTemplate db, TransactionTemplate tx, ReviewProperties config,
                      ReviewGitHubApp app, ReviewGitHubClient github) {
        this.db = db;
        this.tx = tx;
        this.config = config;
        this.app = app;
        this.github = github == null ? new ReviewGitHubClient(app) : github;
    }

    record Status(boolean enabled, String login, String installUrl, List<String> repositories, boolean reconnect) {}
    record Start(String url, String state) {}
    private record Link(UUID key, long githubId, String login, String sealed) {}

    boolean enabled() {
        return app != null && config.isConnectedRepositories() && config.getGithubGrantDirectory() != null;
    }

    private void check(UUID owner, UUID product) {
        if (!enabled() || owner == null || product == null || db.queryForList(
                "select id from product_profiles where id=? and owner_id=?", UUID.class, product, owner).isEmpty())
            throw denied();
    }

    private Link find(UUID owner, UUID product) {
        return db.query("""
                select link_id, github_id, login, sealed_tokens from review_github_links
                where owner_id=? and product_id=?
                """,(rs,n)->new Link(rs.getObject(1,UUID.class),rs.getLong(2),rs.getString(3),rs.getString(4)),
                owner,product).stream().findFirst().orElse(null);
    }

    Start start(UUID owner, UUID product, String challenge) {
        check(owner,product);
        Start request = authorization(challenge);
        long now = System.currentTimeMillis();
        db.update("delete from review_github_attempts where expires_at<=?",now);
        db.update("insert into review_github_attempts(state_hash,owner_id,product_id,challenge,expires_at) values(?,?,?,?,?)",
                hash(request.state()),owner,product,challenge,now + 600_000);
        return request;
    }

    Start authorization(String challenge) {
        if (!enabled()) throw denied();
        if (challenge == null || !challenge.matches("[A-Za-z0-9_-]{43}")) throw invalid();
        byte[] bytes = new byte[32];
        new SecureRandom().nextBytes(bytes);
        String state = Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
        return new Start("https://github.com/login/oauth/authorize?client_id=" + app.client
                + "&redirect_uri=" + URLEncoder.encode(app.callback, UTF_8)
                + "&scope=offline_access&state=" + state + "&code_challenge=" + challenge + "&code_challenge_method=S256",state);
    }

    void finish(UUID owner, UUID product, String code, String state, String verifier) {
        check(owner,product);
        String challenge = callbackChallenge(code,state,verifier);
        // Mark in flight before network I/O. Disconnect invalidates even a callback in progress.
        if (db.update("""
                update review_github_attempts set challenge='used' where state_hash=? and owner_id=? and product_id=?
                and challenge=? and expires_at>?
                """,hash(state),owner,product,challenge,System.currentTimeMillis()) != 1) throw denied();
        complete(owner,product,code,state,verifier);
    }

    static String callbackChallenge(String code, String state, String verifier) {
        if (code == null || !code.matches("[a-zA-Z0-9_-]{10,256}") || state == null || !state.matches("[a-zA-Z0-9_-]{43}")
                || verifier == null || !verifier.matches("[a-zA-Z0-9_-]{43,128}")) throw invalid();
        return Base64.getUrlEncoder().withoutPadding().encodeToString(HexFormat.of().parseHex(hash(verifier)));
    }

    private void complete(UUID owner,UUID product,String code,String state,String verifier) {
        String payload = github.authorize(code,verifier);
        String access = text(object(payload),"access",4096);
        try {
            var identity = github.identity(access);
            var key = UUID.randomUUID();
            var sealed = app.seal(payload,owner,product,key);
            tx.executeWithoutResult(transaction -> {
                lock(owner,product);
                if (db.update("delete from review_github_attempts where state_hash=? and challenge='used' and expires_at>?",
                        hash(state),System.currentTimeMillis()) != 1) throw denied();
                db.update("delete from review_github_attempts where owner_id=? and product_id=?",owner,product);
                var existing = find(owner,product);
                if (existing != null && existing.githubId != identity.id()) throw conflict();
                db.update("delete from review_github_links where owner_id=? and product_id=?",owner,product);
                db.update("""
                        insert into review_github_links(owner_id,product_id,link_id,github_id,login,sealed_tokens)
                        values(?,?,?,?,?,?)
                        """,owner,product,key,identity.id(),identity.login(),sealed);
            });
        } catch (RuntimeException ex) {
            github.revokeUser(access);
            throw ex;
        }
    }

    private void lock(UUID owner, UUID product) {
        if (db.queryForList("select id from product_profiles where id=? and owner_id=? for update",
                UUID.class,product,owner).isEmpty()) throw denied();
    }

    private String userToken(UUID owner, UUID product, Link link, boolean refresh) {
        var tokens = object(app.open(link.sealed,owner,product,link.key));
        long now = Instant.now().getEpochSecond();
        if (!refresh && ((Number)tokens.get("expires")).longValue() > now + 300) return text(tokens,"access",4096);
        // GitHub rotates refresh tokens on use. Lock only this link, not every user's GitHub calls.
        return tx.execute(transaction -> {
            var sealed = db.queryForList("select sealed_tokens from review_github_links where link_id=? for update",
                    String.class,link.key);
            if (sealed.isEmpty()) throw denied();
            var current = object(app.open(sealed.getFirst(),owner,product,link.key));
            if ((!refresh || !link.sealed.equals(sealed.getFirst())) && ((Number)current.get("expires")).longValue() > now + 300)
                return text(current,"access",4096);
            if (((Number)current.get("until")).longValue() <= now) throw denied();
            String payload = github.refresh(text(current,"refresh",4096));
            db.update("update review_github_links set sealed_tokens=? where link_id=?",
                    app.seal(payload,owner,product,link.key),link.key);
            return text(object(payload),"access",4096);
        });
    }

    Status status(UUID owner, UUID product) {
        if (!enabled()) return new Status(false,null,null,List.of(),false);
        check(owner,product);
        var link = find(owner,product);
        String url = "https://github.com/apps/" + app.slug + "/installations/new";
        if (link == null) return new Status(true,null,url,List.of(),false);
        try {
            var names = github.repositories(userToken(owner,product,link,false));
            return new Status(true,link.login,url,names,false);
        } catch (ResponseStatusException ex) {
            if (ex.getStatusCode().value() != 403) throw ex;
            return new Status(true,link.login,url,List.of(),true);
        }
    }

    UUID requireLink(UUID owner, UUID product) {
        check(owner,product);
        var link = find(owner,product);
        if (link == null) throw denied();
        return link.key;
    }

    void renew(UUID owner, UUID product, String name, Long expectedId) {
        if (enabled()) renew(owner,product,name,expectedId,null);
    }

    private void renew(UUID owner, UUID product, String name, Long expectedId, UUID expectedLink) {
        check(owner,product);
        var link = find(owner,product);
        if (link == null || expectedLink != null && !expectedLink.equals(link.key)) throw denied();
        var files = config.githubAccess(owner,product);
        ReviewGitHubClient.Grant next;
        try {
            // Explicit commit refresh also proves the refresh grant is still usable.
            boolean refresh = expectedId == null && !db.queryForList("""
                    select source_id from connected_review_repositories where owner_id=? and product_id=?
                    and lower(repository_name)=lower(?)
                    """, UUID.class, owner, product, name).isEmpty();
            next = github.issue(userToken(owner,product,link,refresh),name,expectedId);
        } catch (ResponseStatusException failure) {
            if (failure.getStatusCode().value() == 403) {
                var previous = files.remove(name);
                if (previous != null) github.revokeGrant(previous);
            }
            throw failure;
        }
        try {
            String old = tx.execute(transaction -> {
                lock(owner,product);
                var current = find(owner,product);
                if (current == null || !current.key.equals(link.key)) throw denied();
                String previous = files.currentToken(name);
                files.publish(name,next);
                return previous;
            });
            if (old != null && !old.equals(next.token)) github.revokeGrant(old);
        } catch (RuntimeException ex) {
            github.revokeGrant(next.token);
            throw ex;
        }
    }

    void prepare(UUID owner,UUID product,ReviewRepository pin) {
        if (pin.privateRepositoryId() != null) renew(owner,product,pin.name(),pin.privateRepositoryId());
    }

    void preparePrivate(UUID owner, UUID product, ReviewRepository pin, UUID expectedLink) {
        if (pin.privateRepositoryId() == null || expectedLink == null) throw denied();
        renew(owner,product,pin.name(),pin.privateRepositoryId(),expectedLink);
    }

    boolean disconnect(UUID owner, UUID product) {
        check(owner,product);
        var grants = new ArrayList<String>();
        var old = tx.execute(transaction -> {
            lock(owner,product);
            db.update("delete from review_github_attempts where owner_id=? and product_id=?",owner,product);
            var link = find(owner,product);
            db.update("delete from review_github_links where owner_id=? and product_id=?",owner,product);
            grants.addAll(config.githubAccess(owner,product).cleanup());
            return link;
        });
        grants.forEach(github::revokeGrant);
        if (old == null) return true;
        try {
            return github.revokeUser(text(object(app.open(old.sealed,owner,product,old.key)),"access",4096));
        } catch (ResponseStatusException unavailable) { return false; }
    }
}
