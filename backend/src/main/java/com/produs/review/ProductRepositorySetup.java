package com.produs.review;

import com.produs.product.ProductProfile;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

import static com.produs.review.ReviewJson.*;

/** Isolated owner setup: no product, worker grant or scan source before confirmation. */
@Service
@RequiredArgsConstructor
public class ProductRepositorySetup {
    private final JdbcTemplate db;
    private final ConnectedGitHub github;
    private final ReviewGitHubLinks links;
    private final ConnectedRepositories repositories;
    private final ReviewProperties config;

    record Setup(UUID id, boolean privateEnabled) {}
    record Preview(UUID verification, String name, String branch, String revision, String description,
                   String language, String homepage, long expiresAt) {}
    private record SetupLink(UUID id, Long githubId, String login, String sealed) {}

    private void enabled() {
        if (!config.isConnectedRepositories() || !config.isOwnerEnabled() || !config.isEnabled()) throw denied();
    }

    // Expired setup credentials must not linger when there are no new sign-ups.
    @org.springframework.scheduling.annotation.Scheduled(fixedDelay=300000,initialDelay=300000)
    void clearExpired() {
        if (config.isEnabled() && config.isOwnerEnabled()) {
            db.update("delete from product_repository_setup where expires_at<=?",System.currentTimeMillis());
        }
    }

    Setup begin(UUID owner) {
        enabled();
        long now = System.currentTimeMillis();
        UUID id = UUID.randomUUID();
        db.update("insert into product_repository_setup(id,owner_id,expires_at) values(?,?,?)",
                id,owner,now+1800000);
        return new Setup(id, links.enabled());
    }

    private SetupLink lookup(UUID owner, UUID id) {
        enabled();
        return db.query("""
            select link_id,github_id,login,sealed_tokens from product_repository_setup
            where id=? and owner_id=? and expires_at>?
            """, (rs,n) -> new SetupLink(rs.getObject(1,UUID.class),rs.getObject(2,Long.class),
                rs.getString(3),rs.getString(4)), id,owner,System.currentTimeMillis())
                .stream().findFirst().orElseThrow(ReviewJson::denied);
    }

    ReviewGitHubLinks.Start start(UUID owner, UUID id, String challenge) {
        lookup(owner,id);
        var request = links.authorization(challenge);
        if (db.update("""
                update product_repository_setup set challenge=?,state_hash=?,callback_until=?,verification=null
                where id=? and owner_id=? and expires_at>?
                """,challenge,hash(request.state()),System.currentTimeMillis()+600000,
                id,owner,System.currentTimeMillis())!=1) throw denied();
        return request;
    }

    void finish(UUID owner, UUID id, String code, String state, String verifier) {
        enabled();
        if (!links.enabled()) throw denied();
        String challenge = ReviewGitHubLinks.callbackChallenge(code,state,verifier);
        long now = System.currentTimeMillis();
        if (db.update("""
                update product_repository_setup set challenge='used'
                where id=? and owner_id=? and expires_at>? and callback_until>? and challenge=? and state_hash=?
                """,id,owner,now,now,challenge,hash(state))!=1) throw denied();
        var payload = links.github.authorize(code,verifier);
        String token = text(object(payload),"access",4096);
        try {
            var identity = links.github.identity(token);
            var key = UUID.randomUUID();
            now = System.currentTimeMillis();
            if (db.update("""
                    update product_repository_setup set link_id=?,github_id=?,login=?,sealed_tokens=?,
                    state_hash=null,challenge=null,verification=null
                    where id=? and owner_id=? and expires_at>? and callback_until>? and challenge='used' and state_hash=?
                    """,key,identity.id(),identity.login(),links.app.seal(payload,owner,id,key),
                    id,owner,now,now,hash(state))!=1) throw denied();
        } catch (RuntimeException e) {
            links.github.revokeUser(token);
            throw e;
        }
    }

    private String access(UUID owner, UUID id, SetupLink link) {
        if (!links.enabled() || link.id()==null) throw denied();
        var tokens = object(links.app.open(link.sealed(),owner,id,link.id()));
        if (((Number) tokens.get("expires")).longValue() <= Instant.now().getEpochSecond()) throw denied();
        return text(tokens,"access",4096);
    }

    ReviewGitHubLinks.Status status(UUID owner, UUID id) {
        var link = lookup(owner,id);
        if (!links.enabled()) return new ReviewGitHubLinks.Status(false,null,null,List.of(),false);
        var url = "https://github.com/apps/" + links.app.slug + "/installations/new";
        if (link.id()==null) return new ReviewGitHubLinks.Status(true,null,url,List.of(),false);
        try {
            var names = links.github.repositories(access(owner,id,link));
            return new ReviewGitHubLinks.Status(true,link.login(),url,names,false);
        } catch (org.springframework.web.server.ResponseStatusException e) {
            if (e.getStatusCode().value()!=403) throw e;
            return new ReviewGitHubLinks.Status(true,link.login(),url,List.of(),true);
        }
    }

    boolean disconnect(UUID owner, UUID id) {
        var link=lookup(owner,id);
        if (db.update("""
                update product_repository_setup set challenge=null,state_hash=null,link_id=null,sealed_tokens=null,
                login=null,github_id=null,verification=null where id=? and owner_id=? and link_id is not distinct from ?
                """,id,owner,link.id())!=1) throw conflict();
        return link.id()==null || links.github.revokeUser(access(owner,id,link));
    }

    Preview verify(UUID owner, UUID id, String url, String branch, boolean privateAccess, boolean authorized) {
        if (!authorized) throw denied();
        var link = lookup(owner,id);
        var target = ConnectedGitHub.Target.parse(url,branch);
        if (privateAccess && !links.enabled()) throw denied();
        var grant = privateAccess ? links.github.issue(access(owner,id,link),target.name(),null) : null;
        ConnectedGitHub.Details details;
        try {
            details = github.details(target,grant==null ? null :
                    new PrivateGitHubAccess.Access(target.name(),grant.id,grant.token));
        } finally {
            if (grant!=null) links.github.revokeGrant(grant.token);
        }
        var head=details.head();
        UUID verification=UUID.randomUUID();
        long now=System.currentTimeMillis();
        if(db.update("""
                update product_repository_setup set repository_name=?,branch=?,revision=?,private_id=?,
                verification=?,expires_at=? where id=? and owner_id=? and expires_at>?
                and link_id is not distinct from ?
                """,head.name(),head.branch(),head.revision(),grant==null ? null : grant.id,
                verification,now+1800000,id,owner,now,link.id())!=1) throw conflict();
        return new Preview(verification,head.name(),head.branch(),head.revision(),details.description(),
                details.language(),details.homepage(),now+1800000);
    }

    // Consume exactly once in the same transaction that saves the profile and any idea history.
    @Transactional(propagation=Propagation.MANDATORY)
    public UUID attach(ProductProfile product, UUID verification) {
        if (verification==null) throw invalid();
        enabled();
        var owner=product.getOwner().getId();
        var row=db.query("""
            select * from product_repository_setup where verification=? and owner_id=? and expires_at>? for update
            """,(rs,n)->new Verified(rs.getObject("id",UUID.class),
                new ConnectedGitHub.Head(rs.getString("repository_name"),rs.getString("branch"),rs.getString("revision")),
                rs.getObject("private_id",Long.class)),verification,owner,System.currentTimeMillis())
                .stream().findFirst().orElseThrow(ReviewJson::conflict);
        var canonical="https://github.com/"+row.head().name();
        if (!canonical.equals(product.getRepositoryUrl())) throw conflict();
        if (row.privateId()!=null) {
            var link=lookup(owner,row.id());
            access(owner,row.id(),link);
            String payload=links.app.open(link.sealed(),owner,row.id(),link.id());
            db.update("""
                    insert into review_github_links(owner_id,product_id,link_id,github_id,login,sealed_tokens)
                    values(?,?,?,?,?,?)
                    """,owner,product.getId(),link.id(),link.githubId(),link.login(),
                    links.app.seal(payload,owner,product.getId(),link.id()));
        }
        var source=repositories.insert(owner,product.getId(),row.head(),System.currentTimeMillis(),row.privateId());
        if (db.update("delete from product_repository_setup where verification=? and owner_id=?",verification,owner)!=1)
            throw conflict();
        return source.id();
    }
    private record Verified(UUID id, ConnectedGitHub.Head head, Long privateId) {}
}
