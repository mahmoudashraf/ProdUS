package com.produs.review;

import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;

import java.util.List;
import java.util.Objects;
import java.util.UUID;

import static com.produs.review.ReviewJson.*;

@Service
@RequiredArgsConstructor
public class ConnectedRepositories {
    private final JdbcTemplate db;
    private final TransactionTemplate transactions;
    private final ReviewProperties config;
    private final ConnectedGitHub github;

    record Repository(UUID id, String provider, String name, String branch, String revision, long updatedAt,
                      @com.fasterxml.jackson.annotation.JsonInclude(com.fasterxml.jackson.annotation.JsonInclude.Include.NON_NULL)
                      Long privateRepositoryId) {}
    record Listing(boolean enabled, List<Repository> repositories,
                   @com.fasterxml.jackson.annotation.JsonInclude(com.fasterxml.jackson.annotation.JsonInclude.Include.NON_EMPTY)
                   List<String> privateRepositories,
                   @com.fasterxml.jackson.annotation.JsonInclude(com.fasterxml.jackson.annotation.JsonInclude.Include.NON_DEFAULT)
                   boolean githubSelfService) {
        Listing(boolean enabled, List<Repository> repositories) { this(enabled, repositories, List.of(), false); }
    }

    private record Stored(ReviewRepository pin, long updatedAt, String status) {
        boolean authorized() { return "AUTHORIZED".equals(status); }
        Repository item() {
            return new Repository(pin.sourceId(), pin.provider(), pin.name(), pin.branch(), pin.revision(), updatedAt,
                    pin.privateRepositoryId());
        }
    }

    private static final String TAG = "produs-review-public-v1:";
    private static final String PRIVATE = "produs-review-private-v1:";

    private static String reference(ReviewRepository pin) {
        return (pin.privateRepositoryId() == null ? TAG : PRIVATE + pin.privateRepositoryId() + ":") + pin.revision();
    }
    private static final String SELECT = """
            select c.source_id,c.provider,c.repository_name,c.branch,c.revision,c.evidence_id,c.updated_at,
                   s.authorization_status,s.external_reference,
                   (s.owner_id=c.owner_id and s.product_profile_id=c.product_id and s.provider_type=c.provider
                    and s.external_repository_full_name=c.repository_name and s.default_branch=c.branch
                    and s.external_installation_id is null) as bound
            from connected_review_repositories c
            join product_profiles p on p.id=c.product_id and p.owner_id=c.owner_id
            join scan_sources s on s.id=c.source_id
            where c.owner_id=? and c.product_id=? and c.provider='GITHUB'
            """;

    // Keep a broken binding distinct from a missing connection: refresh must never adopt its source.
    private static final RowMapper<Stored> ROW = (rs, n) -> {
        String ref = rs.getString("external_reference");
        Long privateId = null;
        if (ref != null && ref.startsWith(PRIVATE)) {
            try {
                privateId = Long.valueOf(ref.substring(PRIVATE.length()).split(":", 2)[0]);
            } catch (NumberFormatException badReference) { throw denied(); }
        }
        var pin = new ReviewRepository(rs.getObject("source_id", UUID.class), rs.getString("provider"),
                rs.getString("repository_name"), rs.getString("branch"), rs.getString("revision"), privateId);
        boolean bound = rs.getBoolean("bound") && reference(pin).equals(ref)
                && pin.source().repositoryId().equals(rs.getObject("evidence_id", UUID.class));
        return new Stored(pin, rs.getLong("updated_at"), bound ? rs.getString("authorization_status") : null);
    };

    public ReviewRepository require(UUID owner, UUID product, UUID sourceId) {
        if (!config.isConnectedRepositories()) throw denied();
        return require(db, owner, product, sourceId);
    }

    public static ReviewRepository require(JdbcTemplate db, UUID owner, UUID product, UUID sourceId) {
        return lookup(db, owner, product, " and c.source_id=?", sourceId);
    }

    public static ReviewRepository requireEvidence(JdbcTemplate db, UUID owner, UUID product, UUID evidenceId) {
        return lookup(db, owner, product, " and c.evidence_id=?", evidenceId);
    }

    private static ReviewRepository lookup(JdbcTemplate db, UUID owner, UUID product, String filter, UUID id) {
        if (owner == null || product == null || id == null) throw denied();
        return db.query(SELECT + filter, ROW, owner, product, id).stream()
                .filter(Stored::authorized).findFirst().orElseThrow(ReviewJson::denied).pin();
    }

    /** Only locally bound, authorized revisions. Never look up or renew a GitHub grant on this read. */
    public List<String> releaseRevisions(UUID owner, UUID product) {
        if (!config.isConnectedRepositories()) return List.of();
        return db.query(SELECT + " order by c.source_id", ROW, owner, product).stream()
                .filter(Stored::authorized).map(Stored::pin)
                .map(pin -> pin.sourceId() + ":" + pin.revision()).toList();
    }

    Listing list(UUID owner, UUID product) {
        checkProduct(owner, product, false);
        if (!config.isConnectedRepositories()) return new Listing(false, List.of());
        var items = db.query(SELECT + " order by c.updated_at desc, c.source_id", ROW, owner, product).stream()
                .filter(Stored::authorized).map(Stored::item).toList();
        boolean selfService = config.getGithubCredentialsFile() != null && config.getGithubGrantDirectory() != null;
        return new Listing(true, items, selfService ? List.of() : config.githubAccess(owner, product).names(), selfService);
    }

    Repository connect(UUID owner, UUID product, String url, String branch, boolean authorized) {
        return connect(owner, product, url, branch, authorized, false);
    }

    Repository connect(UUID owner, UUID product, String url, String branch, boolean authorized, boolean privateAccess) {
        if (!config.isConnectedRepositories() || !authorized) throw denied();
        checkProduct(owner, product, false);
        var target = ConnectedGitHub.Target.parse(url, branch);
        var before = current(owner, product, target.name(), false);
        var access = privateAccess ? config.githubAccess(owner, product).require(target.name(), null) : null;
        Long privateId = access == null ? null : access.repositoryId;
        var head = access == null ? github.resolve(target) : github.resolve(target, access);
        // Never hold a connection or row lock while waiting on GitHub. Serialize with owner approval.
        return transactions.execute(tx -> {
            checkProduct(owner, product, true);
            var previous = current(owner, product, target.name(), true);
            if (!Objects.equals(previous, before)) throw conflict();
            long now = System.currentTimeMillis();
            if (previous != null) {
                var pin = previous.pin();
                if (previous.authorized() && Objects.equals(pin.privateRepositoryId(), privateId)
                        && pin.name().equals(head.name()) && pin.branch().equals(head.branch())
                        && pin.revision().equals(head.revision())) {
                    db.update("update connected_review_repositories set updated_at=? where source_id=?", now, pin.sourceId());
                    return new Stored(pin, now, previous.status()).item();
                }
                // Supersede, never repoint, an ID that may already be in a pending grant.
                if (previous.authorized()) {
                    db.update("update scan_sources set authorization_status='REVOKED', updated_at=current_timestamp where id=?",
                            pin.sourceId());
                }
                db.update("delete from connected_review_repositories where source_id=?", pin.sourceId());
            }
            var next = insert(owner, product, head, now, privateId);
            if (previous != null && previous.authorized() && previous.pin().name().equals(next.name())
                    && Objects.equals(previous.pin().privateRepositoryId(), privateId) && config.isOwnerEnabled()) {
                // Refresh changes the authorization pointer only. Never repoint past citations.
                db.update("""
                        update product_review_runs set source_id=? where owner_id=? and product_id=? and source_id=?
                        """, next.id(), owner, product, previous.pin().sourceId());
            }
            return next;
        });
    }

    private void checkProduct(UUID owner, UUID product, boolean lock) {
        if (owner == null || product == null || db.queryForList(
                "select id from product_profiles where id=? and owner_id=?" + (lock ? " for update" : ""),
                UUID.class, product, owner).isEmpty()) throw denied();
    }

    private Stored current(UUID owner, UUID product, String name, boolean lock) {
        var rows = db.query(SELECT + " and lower(c.repository_name)=lower(?)" + (lock ? " for update" : ""),
                ROW, owner, product, name);
        if (rows.isEmpty()) return null;
        var current = rows.getFirst();
        if (rows.size() != 1 || !(current.authorized() || "REVOKED".equals(current.status()))) throw denied();
        return current;
    }

    Repository insert(UUID owner, UUID product, ConnectedGitHub.Head head, long now, Long privateId) {
        var pin = new ReviewRepository(UUID.randomUUID(), "GITHUB", head.name(), head.branch(), head.revision(), privateId);
        db.update("""
                insert into scan_sources(id,owner_id,product_profile_id,provider_type,display_name,external_reference,
                    external_repository_full_name,default_branch,authorization_status,scope_note,created_by,created_at,updated_at)
                values(?,?,?,?,?,?,?,?,'AUTHORIZED',?,?,current_timestamp,current_timestamp)
                """, pin.sourceId(), owner, product, pin.provider(), pin.name(), reference(pin), pin.name(),
                pin.branch(), privateId == null ? "Public repository review" : "Private repository review", owner);
        db.update("""
                insert into connected_review_repositories(source_id,owner_id,product_id,provider,repository_name,
                    branch,revision,evidence_id,updated_at) values(?,?,?,?,?,?,?,?,?)
                """, pin.sourceId(), owner, product, pin.provider(), pin.name(), pin.branch(), pin.revision(),
                pin.source().repositoryId(), now);
        return new Stored(pin, now, "AUTHORIZED").item();
    }
}
