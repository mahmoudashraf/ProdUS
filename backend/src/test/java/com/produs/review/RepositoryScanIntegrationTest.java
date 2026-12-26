package com.produs.review;

import com.produs.entity.User;
import com.produs.product.ProductProfile;
import com.produs.scanner.ScannerEvidenceItem;
import jakarta.persistence.EntityManager;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.orm.jpa.DataJpaTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.web.method.annotation.AuthenticationPrincipalArgumentResolver;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.jdbc.Sql;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.server.ResponseStatusException;

import java.util.List;
import java.util.Map;
import java.util.UUID;

import static com.produs.review.ReviewJson.json;
import static org.assertj.core.api.Assertions.*;
import static org.mockito.AdditionalAnswers.delegatesTo;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@DataJpaTest(showSql = false, properties = {"spring.liquibase.enabled=false", "spring.jpa.hibernate.ddl-auto=create-drop"})
@ActiveProfiles("test")
@Sql(scripts = "/db/changelog/V041__connected_review_repositories.sql", executionPhase = Sql.ExecutionPhase.BEFORE_TEST_CLASS)
@Transactional(propagation = Propagation.NOT_SUPPORTED)
class RepositoryScanIntegrationTest {
    private static final String ENDPOINT = "/api/scanner/reviews/repositories/{id}/scan";
    private static final String REVISION = "a".repeat(40);
    private static final RepositoryScanMetrics METRICS = new RepositoryScanMetrics(3, List.of(
            new RepositoryScanMetrics.Hotspot("src/Large.java", 90_000),
            new RepositoryScanMetrics.Hotspot("src/Other.java", 80_000)));

    @Autowired JdbcTemplate db;
    @Autowired EntityManager entities;
    @Autowired TransactionTemplate tx;

    private final ReviewProperties config = mock(ReviewProperties.class);
    private final RepositoryScanGitHub github = mock(RepositoryScanGitHub.class);
    private final User owner = User.builder().email(UUID.randomUUID() + "@example.invalid")
            .role(User.UserRole.PRODUCT_OWNER).build();
    private UUID product;
    private UUID source;
    private ReviewRepository pin;
    private RepositoryScanService scans;

    @BeforeEach
    void connect() {
        when(config.ownerReady()).thenReturn(true);
        when(config.isConnectedRepositories()).thenReturn(true);
        product = tx.execute(status -> {
            entities.persist(owner);
            var profile = new ProductProfile();
            profile.setOwner(owner);
            profile.setName("Example");
            entities.persist(profile);
            return profile.getId();
        });
        source = connectRevision(REVISION);
        pin = ConnectedRepositories.require(db, owner.getId(), product, source);
        scans = new RepositoryScanService(config, db, github, tx, entities);
    }

    private UUID connectRevision(String revision) {
        var resolver = mock(ConnectedGitHub.class);
        when(resolver.resolve(any())).thenReturn(new ConnectedGitHub.Head("example/project", "main", revision));
        return new ConnectedRepositories(db, tx, config, resolver)
                .connect(owner.getId(), product, "https://github.com/example/project", "main", true).id();
    }

    @Test
    void ownerEndpointCreatesFreshRunsWithEligibleRedactedEvidenceEvenWhenNextScanIsEmpty() throws Exception {
        when(github.scan(pin)).thenReturn(METRICS, new RepositoryScanMetrics(2, List.of()));
        var mvc = MockMvcBuilders.standaloneSetup(new RepositoryScanController(scans, mock(ConnectedRepositories.class),
                        mock(ReviewGitHubLinks.class)))
                .setCustomArgumentResolvers(new AuthenticationPrincipalArgumentResolver()).build();
        UUID first;
        String request = json(Map.of("productId", product));
        try {
            mvc.perform(post(ENDPOINT, source).contentType("application/json").content(request))
                    .andExpect(status().isForbidden());
            SecurityContextHolder.getContext().setAuthentication(
                    UsernamePasswordAuthenticationToken.authenticated(owner, null, List.of()));
            mvc.perform(post(ENDPOINT, source).contentType("application/json")
                    .content(json(Map.of("productId", product, "mode", UUID.randomUUID()))))
                    .andExpect(status().isBadRequest());
            var response = mvc.perform(post(ENDPOINT, source).contentType("application/json").content(request))
                    .andExpect(status().isOk()).andReturn().getResponse();
            var result = ReviewJson.object(response.getContentAsByteArray());
            assertThat(result).containsOnlyKeys("scanId", "findings", "files")
                    .containsEntry("findings", 2).containsEntry("files", 3);
            first = UUID.fromString((String) result.get("scanId"));
        } finally {
            SecurityContextHolder.clearContext();
        }

        var rows = new NamedParameterJdbcTemplate(db).queryForList("""
                select f.affected_component, f.severity, f.finding_category, e.summary, e.redaction_status,
                       t.normalized_count, r.scan_plan
                """ + ReviewGrants.ELIGIBLE + """
                and r.id=:scan and s.id=:source and r.requested_by=:owner and e.created_by=:owner
                and r.completed_at is not null and t.completed_at is not null
                and r.workspace_id is null and f.workspace_id is null and e.workspace_id is null
                and t.raw_artifact_ref is null and e.artifact_ref is null
                order by f.affected_component
                """, Map.of("owner", owner.getId(), "product", product, "scan", first, "source", source));
        assertThat(rows).hasSize(2);
        assertThat(rows.getFirst().get("affected_component")).isEqualTo("src/Large.java");
        assertThat(db.queryForObject("select max(reviewed_file_bytes) from scanner_evidence_items where scan_run_id=?",
                Long.class, first)).isEqualTo(90000L);
        assertThat(rows.getFirst().get("summary").toString()).contains("90000").doesNotContain("Large.java");
        for (var row : rows) {
            assertThat(row.get("normalized_count")).isEqualTo(2);
            assertThat(row.get("redaction_status")).isEqualTo("REDACTED");
            assertThat(row.get("severity")).isEqualTo("INFO");
            assertThat(row.get("finding_category")).isEqualTo("MAINTAINABILITY");
            assertThat(row.get("scan_plan").toString()).contains(REVISION);
        }

        var second = scans.scan(owner, product, source);
        assertThat(second.scanId()).isNotEqualTo(first);
        assertThat(second.findings()).isZero();
        assertThat(db.queryForObject("""
                select count(*) from scan_runs r join tool_runs t on t.scan_run_id=r.id
                where r.id=? and r.status='COMPLETED' and t.status='COMPLETED' and t.normalized_count=0
                and not exists (select 1 from normalized_findings f where f.scan_run_id=r.id)
                """, Integer.class, second.scanId())).isOne();
        verify(github, times(2)).scan(pin);
    }

    @Test
    void refreshKeepsFileFingerprintButCreatesIndependentFindings() {
        when(github.scan(any())).thenReturn(METRICS);
        scans.scan(owner, product, source);
        UUID refreshed = connectRevision("b".repeat(40));
        assertThat(refreshed).isNotEqualTo(source);
        scans.scan(owner, product, refreshed);
        var fingerprints = db.queryForList("""
                select fingerprint from normalized_findings where product_profile_id=? and affected_component=?
                """, String.class, product, "src/Large.java");
        assertThat(fingerprints).hasSize(2).containsOnly(fingerprints.getFirst());
    }

    @Test
    void rejectsWrongOwnerProductSourceOrDisabledReviewBeforeFetching() {
        var other = User.builder().id(UUID.randomUUID()).role(User.UserRole.PRODUCT_OWNER).build();
        assertThatThrownBy(() -> scans.scan(other, product, source)).isInstanceOf(ResponseStatusException.class);
        assertThatThrownBy(() -> scans.scan(owner, UUID.randomUUID(), source)).isInstanceOf(ResponseStatusException.class);
        assertThatThrownBy(() -> scans.scan(owner, product, UUID.randomUUID())).isInstanceOf(ResponseStatusException.class);
        when(config.isConnectedRepositories()).thenReturn(false);
        assertThatThrownBy(() -> scans.scan(owner, product, source)).isInstanceOf(ResponseStatusException.class);
        when(config.isConnectedRepositories()).thenReturn(true);
        when(config.ownerReady()).thenReturn(false);
        assertThatThrownBy(() -> scans.scan(owner, product, source)).isInstanceOf(ResponseStatusException.class);
        verifyNoInteractions(github);
    }

    @Test
    void rechecksAuthorizationAfterFetchOutsideTransaction() {
        when(github.scan(pin)).thenAnswer(call -> {
            assertThat(TransactionSynchronizationManager.isActualTransactionActive()).isFalse();
            db.update("update scan_sources set authorization_status='REVOKED' where id=?", source);
            return METRICS;
        });
        assertThatThrownBy(() -> scans.scan(owner, product, source)).isInstanceOf(ResponseStatusException.class);
        assertNoScan();
    }

    @Test
    void evidenceFailureRollsBackEvenAlreadyFlushedInserts() {
        when(github.scan(pin)).thenReturn(METRICS);
        var failing = mock(EntityManager.class, delegatesTo(entities));
        doAnswer(call -> {
            entities.flush();
            throw new IllegalStateException("Evidence insert failed");
        }).when(failing).persist(isA(ScannerEvidenceItem.class));
        var service = new RepositoryScanService(config, db, github, tx, failing);
        assertThatThrownBy(() -> service.scan(owner, product, source)).hasMessage("Evidence insert failed");
        assertNoScan();
    }

    private void assertNoScan() {
        assertThat(db.queryForObject("select count(*) from scan_runs where product_profile_id=?", Integer.class, product))
                .isZero();
    }
}
