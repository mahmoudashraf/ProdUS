package com.produs.review;

import com.produs.entity.User;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.core.io.ClassPathResource;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.embedded.EmbeddedDatabase;
import org.springframework.jdbc.datasource.embedded.EmbeddedDatabaseBuilder;
import org.springframework.jdbc.datasource.embedded.EmbeddedDatabaseType;
import org.springframework.jdbc.datasource.init.ResourceDatabasePopulator;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.server.ResponseStatusException;

import java.net.URI;
import java.net.http.HttpClient;
import java.util.*;

import static com.produs.review.ReviewJson.*;
import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.*;

class ReviewArchiveTest {
    private final EmbeddedDatabase dataSource =
            new EmbeddedDatabaseBuilder().generateUniqueName(true).setType(EmbeddedDatabaseType.H2).build();
    private final JdbcTemplate db = new JdbcTemplate(dataSource);
    private final TransactionTemplate tx = new TransactionTemplate(new DataSourceTransactionManager(dataSource));
    private final NamedParameterJdbcTemplate named = new NamedParameterJdbcTemplate(db);
    private final ReviewProperties config = spy(new ReviewProperties());
    private final ReviewRuntimeClient runtime = mock(ReviewRuntimeClient.class);
    private final ReviewGrants grants = new ReviewGrants(db, named, config);
    private final ConnectedGitHub github = mock(ConnectedGitHub.class);
    private final ConnectedRepositories connections = new ConnectedRepositories(db, tx, config, github);
    private final ReviewArchive archive = new ReviewArchive(db, named, config, grants, connections);
    private final OwnerReviewStore store = store(runtime);
    private final OwnerReviewController controller = new OwnerReviewController(store, grants, runtime, mock(ReviewGitHubLinks.class));
    private final ReviewOutbox outbox = new ReviewOutbox(db, tx, grants, config, mock(ReviewDelivery.class),
            new ProductReviewFindings(db, config, grants, tx));
    private final User owner = User.builder().id(new UUID(0, 1)).build();
    private final UUID product = new UUID(0, 2);
    private final UUID scan = UUID.randomUUID();
    private final UUID source = new UUID(0, 3);
    private final UUID item = UUID.randomUUID();
    private final String evidence = "e-" + hash("ref:" + item).substring(0, 32);

    private OwnerReviewStore store(ReviewRuntimeClient client) {
        return new OwnerReviewStore(grants, new ReviewOutputs(grants, mock(ReviewEvents.class), db),
                client, config, db, named, archive, null);
    }

    @BeforeEach
    void setUp() {
        ReviewSchema.specialist(config);
        config.setBindingId("binding");
        config.setApplicationSubject("subject");
        doReturn(true).when(config).ready();
        doReturn(true).when(config).ownerReady();
        when(runtime.target()).thenReturn("target");

        db.execute("create table users(id uuid primary key)");
        db.execute("create table product_profiles(id uuid primary key, owner_id uuid)");
        db.execute("""
                create table scan_sources(id uuid primary key, owner_id uuid, product_profile_id uuid,
                    authorization_status varchar, provider_type varchar, external_repository_full_name varchar,
                    default_branch varchar, external_reference varchar, external_installation_id varchar)
                """);
        db.execute("""
                create table scan_runs(id uuid primary key, product_profile_id uuid, scan_source_id uuid,
                    status varchar, cancel_requested boolean, completed_at timestamp, created_at timestamp)
                """);
        db.execute("create table tool_runs(id int, scan_run_id uuid, status varchar)");
        db.execute("""
                create table scanner_evidence_items(id uuid, product_profile_id uuid, scan_run_id uuid, tool_run_id int,
                    finding_id int, redaction_status varchar, confidence_level varchar)
                """);
        db.execute("""
                create table normalized_findings(id int, product_profile_id uuid, scan_run_id uuid, tool_run_id int,
                    evidence_item_id uuid, title varchar, severity varchar)
                """);
        var scripts = new ResourceDatabasePopulator();
        for (String name : List.of("V035__loomai_review", "V036__owner_review_requests", "V037__review_pilot_budget",
                "V038__review_cli_turns", "V039__review_modes", "V040__review_evidence_reservation",
                "V041__connected_review_repositories", "V043__review_allowance", "V044__review_manager_instruction",
                "V045__review_areas", "V047__review_method")) {
            scripts.addScript(new ClassPathResource("db/changelog/" + name + ".sql"));
        }
        scripts.execute(dataSource);
        ReviewSchema.engineeringAreas(db);
        db.update("insert into users values(?)", owner.getId());
        db.update("insert into product_profiles values(?,?)", product, owner.getId());
        db.update("insert into scan_sources(id,owner_id,product_profile_id,authorization_status) values(?,?,?,'AUTHORIZED')",
                source, owner.getId(), product);
        db.update("insert into scan_runs values(?,?,?,'COMPLETED',false,current_timestamp,current_timestamp)", scan, product, source);
        db.update("insert into tool_runs values(1,?,'COMPLETED')", scan);
        db.update("insert into scanner_evidence_items values(?,?,?,1,1,'REDACTED','HIGH')", item, product, scan);
        db.update("insert into normalized_findings values(1,?,?,1,?,'Current title','HIGH')", product, scan, item);
        db.update("""
                insert into review_grants(grant_ref,binding_id,application_subject,owner_id,product_id,scan_id,
                    evidence_ids,snapshot_ref,expires_at,owner_target,owner_request_id,run_id,job_id,job_state,outcome)
                values('ref','binding','subject',?,?,?,?,'snapshot',0,'target',?,'private-run','job','completed','completed')
                """, owner.getId(), product, scan, json(List.of(item)), UUID.randomUUID());
        timeline(evidence);
    }

    private void timeline(String evidence) {
        output(1, Map.of("type","progress","message","private-progress"));
        output(2, Map.of("type","proposal","proposalId","p","revision",1,"status","provisional",
                "summary","superseded","evidenceRefs",List.of(evidence)));
        output(3, Map.of("type","proposal","proposalId","p","revision",2,"status","revised",
                "summary","Keep the batch limit","evidenceRefs",List.of(evidence)));
        output(4, Map.of("type","final","status","completed","summary","Saved assessment",
                "proposals",List.of(Map.of("id","p","revision",2)),"coverage",List.of(evidence),"gaps",List.of()));
    }

    private void output(int ordinal, Map<String, Object> fields) {
        var payload = new HashMap<>(fields);
        payload.put("cursor", "private-" + ordinal);
        payload.put("runId", "private-run");
        db.update("""
                insert into review_outputs(grant_ref,cursor_id,ordinal,proposal_id,revision,status,payload)
                values('ref',?,?,?,?,?,?)
                """, payload.get("cursor"), ordinal, fields.get("proposalId"), fields.get("revision"),
                fields.get("status"), json(payload));
    }

    @AfterEach
    void close() {
        dataSource.shutdown();
    }

    @Test
    void exactLocalFinalSurvivesPurgeAndCanStillBeWithdrawn() {
        db.update("""
                insert into review_allowances(owner_id,month_start,valid_from_utc,expires_at_utc,
                    monthly_starts,daily_starts,monthly_worker_micros,daily_worker_micros,approval_ref)
                values(?,date '2026-01-01',timestamp '2026-01-01 00:00:00',timestamp '2026-02-01 00:00:00',
                    4,2,100000,50000,'approval')
                """, owner.getId());
        db.update("""
                insert into review_allowance_starts(owner_id,request_id,month_start,started_at_utc,worker_micros)
                select owner_id,owner_request_id,date '2026-01-01',timestamp '2026-01-10 00:00:00',25000 from review_grants
                """);
        db.update("""
                insert into review_pilot_calls(job_id,step,reserved_at,reserved_micros,state,finding)
                values('job',1,0,25000,'received','private-finding')
                """);
        db.update("insert into review_events(grant_ref,event_id,seq,payload) values('ref','event',1,'private')");
        db.update("insert into review_commands values('ref','command','hash','private',null,1,null,'private instruction')");
        var report = controller.read(owner, "ref");
        assertThat(report).containsEntry("archived", true).containsEntry("outcome", "completed")
                .containsEntry("evidence", Map.of(evidence, item));
        assertThat(report.get("timeline")).isEqualTo(List.of(
                Map.of("type","proposal","proposalId","p","revision",2,"status","revised",
                        "summary","Keep the batch limit","evidenceRefs",List.of(evidence)),
                Map.of("type","final","status","completed","summary","Saved assessment",
                        "proposals",List.of(Map.of("id","p","revision",2)),"coverage",List.of(evidence),"gaps",List.of())));
        assertThat(json(report)).doesNotContain("private", "superseded", "Current title");
        for (int pass = 0; pass < 2; pass++) {
            outbox.purge();
            assertThat(controller.read(owner, "ref")).isEqualTo(report);
            assertThat(store.options(owner, product).recent()).containsExactly(
                    new OwnerReviewStore.Recent("ref", scan, 0, "completed", 1, true, "LEGACY", true, null));
        }
        assertThat(db.queryForList("select payload from review_outputs", String.class)).hasSize(2)
                .allSatisfy(p -> assertThat(p).doesNotContain("private", "superseded"));
        assertThat(db.queryForObject("select count(*) from review_commands", Integer.class)).isZero();
        assertThat(db.queryForObject("select count(*) from review_events", Integer.class)).isZero();
        assertThat(db.queryForObject("select reserved_micros from review_pilot_calls where finding is null", Integer.class))
                .isEqualTo(25000);
        grants.revoke(owner, "ref");
        assertUnavailable();
        outbox.purge();
        assertThat(db.queryForObject("select worker_micros from review_allowance_starts", Integer.class)).isEqualTo(25000);
        verify(runtime, atLeastOnce()).target();
        verify(runtime, atLeastOnce()).previousArchiveTarget();
        verify(runtime, atLeastOnce()).nativeArchiveTarget();
        verifyNoMoreInteractions(runtime);
    }

    @Test
    void completedEvidenceWithoutProposalsRetainsOnlyTheFinal() {
        config.setOwnerEvidenceEnabled(true);
        config.setPilotId("pilot");
        db.update("update review_grants set review_mode='EVIDENCE'");
        db.update("delete from review_outputs");
        var assessment = Map.<String,Object>of("type", "final", "status", "completed",
                "coverage", List.of(evidence), "gaps", List.of());
        output(1, assessment);
        outbox.purge();
        assertThat(controller.read(owner, "ref")).containsEntry("timeline", List.of(assessment))
                .containsEntry("outcome", "completed").doesNotContainKeys("evidenceUpdates", "detailCount");
        assertThat(store.options(owner, product).recent()).containsExactly(
                new OwnerReviewStore.Recent("ref", scan, 0, "completed", 1, true, "EVIDENCE", true, null));
    }

    private ReviewRepository savedSource(boolean connected) {
        config.setConnectedRepositories(connected);
        config.setPilotId("pilot");
        var pin = new ReviewRepository(source, "GITHUB", "team/repo", "main", "a".repeat(40));
        var repositoryId = pin.source().repositoryId();
        db.update("""
                update scan_sources set provider_type='GITHUB',external_repository_full_name='team/repo',
                    default_branch='main',external_reference=?
                """, "produs-review-public-v1:" + pin.revision());
        if (connected) db.update("""
                insert into connected_review_repositories(source_id,owner_id,product_id,provider,repository_name,
                    branch,revision,evidence_id,updated_at) values(?,?,?,'GITHUB','team/repo','main',?,?,0)
                """, source, owner.getId(), product, pin.revision(), repositoryId);
        else {
            config.setRepository(pin);
            config.setSourceOwnerId(owner.getId());
            config.setSourceProductId(product);
        }
        db.update("update review_grants set review_mode='SOURCE',scan_id=null,evidence_ids=?", json(List.of(repositoryId)));
        db.update("delete from review_outputs");
        timeline("e-" + hash("ref:" + repositoryId).substring(0, 32));
        return pin;
    }

    @Test
    void compactedFixCheckKeepsOnlyItsKindNotTheTaskBrief() {
        savedSource(true);
        db.update("update review_grants set review_areas='DEVOPS',verification_context=?", "{\"text\":\"private brief\"}");
        outbox.purge();
        assertThat(db.queryForObject("select verification_context from review_grants",String.class)).isEqualTo("{}");
        assertThat(controller.read(owner, "ref")).containsEntry("verificationReview",true)
                .doesNotContainKey("verification");
    }

    @Test
    void savedSourceUsesTheLocalConnectionAndDoesNotResolveTheBranch() {
        var pin = savedSource(true);
        outbox.purge();
        assertThat(store.options(owner, product).recent()).containsExactly(
                new OwnerReviewStore.Recent("ref", null, 0, "completed", 1, true, "SOURCE", true, ReviewPlan.ORIGINAL));
        assertThat(controller.read(owner, "ref")).containsEntry("source", pin.source()).containsEntry("archived", true);
        db.update("update scan_sources set authorization_status='REVOKED'");
        assertUnavailable();
        verifyNoInteractions(github);
        verify(runtime, atLeastOnce()).target();
        verify(runtime, atLeastOnce()).previousArchiveTarget();
        verify(runtime, atLeastOnce()).nativeArchiveTarget();
        verifyNoMoreInteractions(runtime);
    }

    @ParameterizedTest
    @ValueSource(booleans={true,false})
    void adaptiveReceiverCanOnlyReadExpiredReportsFromThePinnedFixedRelease(boolean sourceMode) {
        config.setConnectedRepositories(true);
        config.setPilotId("pilot");
        config.setOwnerEvidenceEnabled(true);
        if (sourceMode) savedSource(true);
        else db.update("update review_grants set review_mode='EVIDENCE'");
        var http=mock(HttpClient.class);
        var reader=previousRelease("placeholder",http);
        var client=new ReviewRuntimeClient(config,http);
        var fixed=client.target();
        var nativeKey=client.nativeArchiveTarget();
        db.update("update review_grants set owner_target=?",fixed);
        config.setArchivedFixedRelease(config.getReleaseId());
        config.setArchivedFixedRevision(config.getBindingRevision());
        config.setReleaseId("rel-adaptive");
        config.setBindingRevision(config.getBindingRevision()+1);
        config.setAdaptiveRelease(config.getReleaseId());
        config.setAdaptiveRevision(config.getBindingRevision());
        config.setSkillStudioEnabled(true);
        config.setExtendedRepositoryReview(true);
        config.setAdaptiveTurnSeconds(140);
        config.setManagerProjection("shadow");
        config.setAdaptiveFollowUps(true);
        assertThat(client.target()).isNotEqualTo(fixed);
        assertThat(client.nativeArchiveTarget()).isEqualTo(nativeKey);
        assertThat(client.fixedArchiveTarget()).isEqualTo(fixed);
        var options=reader.options(owner,product,null);
        assertThat(options.recent()).hasSize(1);
        assertThat(options.choices()).isEmpty();
        assertThat(options.ownerEvidence()).isFalse();
        assertThat(options.evidenceAvailable()).isFalse();
        assertThat(grants.available(ReviewProperties.Mode.EVIDENCE)).isFalse();
        assertThat(grants.availableMicros(ReviewProperties.Mode.EVIDENCE)).isZero();
        assertThat(reader.read(owner,"ref")).containsEntry("archived",true);
        config.setArchivedFixedRelease("other");
        assertThat(reader.options(owner,product,null).recent()).isEmpty();
        assertThatThrownBy(()->reader.read(owner,"ref")).hasMessageContaining("403");
        config.setArchivedFixedRelease("rel-test");
        assertThat(client.fixedArchiveTarget()).isEqualTo(fixed);
        db.update("update review_grants set expires_at=?",System.currentTimeMillis()+60000);
        assertThat(reader.options(owner,product,null).recent()).isEmpty();
        assertThatThrownBy(()->reader.read(owner,"ref")).hasMessageContaining("403");
        assertThatThrownBy(()->reader.recover(owner,"ref")).hasMessageContaining("403");
        verifyNoInteractions(http,github);
    }

    // Frozen e017e2e targets, independent of the new reader and its current policy.
    private OwnerReviewController previousRelease(String target, HttpClient http) {
        config.setRuntimeOrigin(URI.create("https://runtime.invalid"));
        config.setDeploymentId("deployment");
        config.setCustomerId("customer");
        config.setTenantId("tenant");
        config.setConnectionId("connection");
        config.setIssuer("issuer");
        config.setAudience("audience");
        var client = new ReviewRuntimeClient(config, http);
        assertThat(client.target()).isNotEqualTo(target);
        db.update("update review_grants set owner_target=?", target);
        return new OwnerReviewController(store(client), grants, client, mock(ReviewGitHubLinks.class));
    }

    @ParameterizedTest
    @ValueSource(booleans = {true, false})
    void previousRepositoryTargetOnlyOpensAuthorizedExpiredReports(boolean connected) {
        var pin = savedSource(connected);
        var http = mock(HttpClient.class);
        var reader = previousRelease(connected
                ? "6ba77f23f3f152a2579878042c1d545950321d33a38a22ec550e3eb210566699"
                : "30ebf063d6a2ec2cd231492e3529e6afc7e888bf4feb6ad1dc617c401dc6efa7", http);
        var other = User.builder().id(UUID.randomUUID()).build();
        for (int pass = 0; pass < 2; pass++) {
            if (pass == 1) outbox.purge();
            var before = db.queryForMap("select * from review_grants");
            assertThat(reader.options(owner, product, null).recent()).containsExactly(
                    new OwnerReviewStore.Recent("ref", null, 0, "completed", 1, true, "SOURCE", true, ReviewPlan.ORIGINAL));
            assertThat(reader.read(owner, "ref")).containsEntry("archived", true).containsEntry("source", pin.source())
                    .doesNotContainKeys("runId", "snapshotRef", "revision");
            assertThatThrownBy(() -> reader.read(other, "ref")).hasMessageContaining("403");
            assertThatThrownBy(() -> reader.options(other, product, null)).hasMessageContaining("403");
            assertThatThrownBy(() -> reader.recover(owner, "ref")).hasMessageContaining("403");
            assertThat(db.queryForMap("select * from review_grants")).isEqualTo(before);
        }
        config.setDeploymentId("different");
        assertThat(reader.options(owner, product, null).recent()).isEmpty();
        assertThatThrownBy(() -> reader.read(owner, "ref")).hasMessageContaining("403");
        config.setDeploymentId("deployment");
        db.update("update scan_sources set authorization_status='REVOKED'");
        assertThatThrownBy(() -> reader.read(owner, "ref")).hasMessageContaining("403");
        verifyNoInteractions(http, github);
    }

    @ParameterizedTest
    @ValueSource(strings = {
            "4b253907e8e7204936fb5171a3d1d56f6087bb2d19a20ebcb8cade79665d814d",
            "59f2f0ac19f607260206bd4d89da38fcdf4088cbf64e6bf4fd810470576e0c9f"
    })
    void previousCombinedReceiverAllowsArchivedEvidenceButNotAnIssuedGrant(String target) {
        config.setConnectedRepositories(true);
        config.setOwnerEvidenceEnabled(true);
        config.setPilotId("pilot");
        db.update("update review_grants set review_mode='EVIDENCE'");
        var http = mock(HttpClient.class);
        var reader = previousRelease(target, http);
        assertThat(reader.options(owner, product, null).recent()).hasSize(1);
        assertThat(reader.read(owner, "ref")).containsEntry("archived", true);
        db.update("update review_grants set outcome='partial'");
        assertThat(reader.options(owner, product, null).recent()).isEmpty();
        assertThatThrownBy(() -> reader.read(owner, "ref")).hasMessageContaining("403");
        db.update("update review_grants set outcome='completed', expires_at=?", System.currentTimeMillis() + 60_000);
        assertThat(reader.options(owner, product, null).recent()).isEmpty();
        assertThatThrownBy(() -> reader.read(owner, "ref")).hasMessageContaining("403");
        assertThatThrownBy(() -> reader.recover(owner, "ref")).hasMessageContaining("403");
        assertThatThrownBy(() -> reader.cancel(owner, "ref", new OwnerReviewController.Cancel(1))).hasMessageContaining("403");
        verifyNoInteractions(http, github);
    }

    @Test
    void expiryNeverGrantsControlOrAccessToOtherOutcomes() {
        assertThatThrownBy(() -> controller.cancel(owner,"ref",new OwnerReviewController.Cancel(1))).hasMessageContaining("403");
        assertThatThrownBy(() -> controller.answer(owner,"ref",new OwnerReviewController.Answer(1,"q","yes")))
                .hasMessageContaining("403");
        assertThatThrownBy(() -> controller.recover(owner,"ref")).hasMessageContaining("403");
        assertThatThrownBy(() -> controller.read(null, "ref")).hasMessageContaining("403");
        assertThatThrownBy(() -> controller.read(User.builder().id(UUID.randomUUID()).build(), "ref")).hasMessageContaining("403");
        for (String outcome : Arrays.asList(null, "cancelled", "expired", "failed", "partial")) {
            db.update("update review_grants set outcome=?", outcome);
            assertUnavailable();
        }
        verify(runtime, atLeastOnce()).target();
        verify(runtime, atLeastOnce()).previousArchiveTarget();
        verify(runtime, atLeastOnce()).nativeArchiveTarget();
        verifyNoMoreInteractions(runtime);
    }

    @Test
    void rechecksTargetProductAndEvidenceEachTime() {
        assertThat(controller.read(owner, "ref")).containsEntry("archived", true);
        when(runtime.target()).thenReturn("different");
        assertUnavailable();
        when(runtime.target()).thenReturn("target");
        db.update("update scan_sources set authorization_status='REVOKED'");
        assertUnavailable();
        db.update("update scan_sources set authorization_status='AUTHORIZED'");
        db.update("update product_profiles set owner_id=?", UUID.randomUUID());
        assertThatThrownBy(() -> controller.read(owner, "ref")).hasMessageContaining("403");
        assertThatThrownBy(() -> store.options(owner, product)).hasMessageContaining("403");
    }

    private void assertUnavailable() {
        assertThatThrownBy(() -> controller.read(owner, "ref")).isInstanceOf(ResponseStatusException.class)
                .hasMessageContaining("403");
        assertThat(store.options(owner, product).recent()).isEmpty();
    }

    @Test
    void missingRevisionOrUnreadableFinalNeverDestroysHistoryOrPromotesOldAdvice() {
        db.update("delete from review_outputs where revision=2");
        assertThatThrownBy(() -> controller.read(owner, "ref")).hasMessageContaining("403");
        outbox.purge();
        assertThat(db.queryForObject("select count(*) from review_outputs", Integer.class)).isEqualTo(3);
        db.update("update review_outputs set payload='unreadable' where ordinal=4");
        outbox.purge();
        assertThat(db.queryForObject("select count(*) from review_outputs", Integer.class)).isEqualTo(3);
        assertThat(db.queryForObject("select run_id from review_grants", String.class)).isEqualTo("private-run");
    }
}
