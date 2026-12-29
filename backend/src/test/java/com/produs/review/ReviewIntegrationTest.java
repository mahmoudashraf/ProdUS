package com.produs.review;

import com.produs.entity.User;
import com.produs.product.ProductProfile;
import com.produs.product.ProductProfileRepository;
import com.produs.repository.UserRepository;
import com.produs.scanner.*;
import com.produs.security.SupabaseJwtAuthenticationFilter;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.test.annotation.DirtiesContext;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.jdbc.Sql;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.web.server.ResponseStatusException;

import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Instant;
import java.util.*;
import java.util.concurrent.*;

import static com.produs.review.ReviewJson.*;
import static java.nio.charset.StandardCharsets.UTF_8;
import static org.assertj.core.api.Assertions.*;
import static org.mockito.AdditionalMatchers.aryEq;
import static org.mockito.Mockito.*;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.authentication;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest(properties = {
        "spring.datasource.url=jdbc:h2:mem:reviews;DB_CLOSE_DELAY=-1;DB_CLOSE_ON_EXIT=FALSE",
        "supabase.url=" + ReviewIntegrationTest.IDENTITY, "supabase.api-key=fixture",
        "produs.mcp.require-auth=true", "produs.mcp.api-key=ordinary",
        "produs.review.enabled=true", "produs.review.starts-enabled=true", "produs.review.worker-enabled=true",
        "produs.review.progress-enabled=true", "produs.review.binding-id=pilot",
        "produs.review.application-subject=produs-backend", "produs.review.runtime-origin=https://runtime.invalid",
        "produs.review.owner-enabled=true", "produs.review.connection-id=connection",
        "produs.engage.enabled=true", "produs.engage.origin=https://owner.invalid",
        "app.cors.allowed-origins=https://owner.invalid",
        "produs.engage.installation-id=fixture","produs.engage.assignment-revision=1",
        "produs.engage.manager-scopes=specialist:workflow-manager@1,specialist:workflow-repository-review@1",
        "produs.review.specialist-id=repository-review",
        "produs.review.binding-revision=1", "produs.review.release-id=rel-test", "produs.review.issuer=test-issuer",
        "produs.review.audience=dep-test", "produs.review.deployment-id=dep-test",
        "produs.review.tenant-id=tenant", "produs.review.customer-id=customer",
        "produs.review.backend-api-key=test-application-backend-key-0000001",
        "produs.review.assertion-signing-key=test-assertion-signing-key-0000002",
        "produs.review.runtime-key-id=runtime", "produs.review.worker-key-id=worker",
        "produs.review.runtime-secret=" + ReviewIntegrationTest.RUNTIME,
        "produs.review.worker-secret=" + ReviewIntegrationTest.WORKER,
        "produs.review.mcp-key=" + ReviewIntegrationTest.MCP,
        // Drive capture and reconciliation explicitly; background jobs otherwise race SKIP LOCKED polls.
        "produs.review.capture-delay-ms=1800000", "produs.review.reconcile-delay-ms=1800000",
        "produs.review.delivery-delay-ms=1800000"
})
@ActiveProfiles("test")
@AutoConfigureMockMvc
@DirtiesContext
@Sql(scripts = {"/db/changelog/V035__loomai_review.sql", "/db/changelog/V036__owner_review_requests.sql",
        "/db/changelog/V037__review_pilot_budget.sql","/db/changelog/V038__review_cli_turns.sql",
        "/db/changelog/V039__review_modes.sql", "/db/changelog/V040__review_evidence_reservation.sql",
        "/db/changelog/V041__connected_review_repositories.sql", "/db/changelog/V043__review_allowance.sql",
        "/db/changelog/V044__review_manager_instruction.sql", "/db/changelog/V045__review_areas.sql",
        "/db/changelog/V046__review_github_links.sql","/db/changelog/V047__review_method.sql","/db/changelog/V059__private_engage.sql",
        "/db/changelog/V074__engage_history.sql"},
        executionPhase = Sql.ExecutionPhase.BEFORE_TEST_CLASS)
class ReviewIntegrationTest {
    static final String IDENTITY = "https://identity.invalid";
    static final String RUNTIME = "test-runtime-secret-for-callbacks-01";
    static final String WORKER = "test-worker-secret-for-events-only-02";
    static final String MCP = "test-dedicated-review-connection-03";
    static final String OWNER = "/api/scanner/review-grants";
    static final String AUTH = ReviewController.BASE + "pilot/authorize";
    static final String OUTPUT = ReviewController.BASE + "pilot/events";

    @Autowired MockMvc mvc;
    @Autowired JdbcTemplate db;
    @Autowired ReviewCommands commands;
    @Autowired ReviewEvents worker;
    @Autowired ReviewGrants grants;
    @Autowired ReviewObservation observations;
    @Autowired ProductReviewFindings retained;
    @Autowired org.springframework.transaction.support.TransactionTemplate tx;
    @Autowired ReviewProperties config;
    @Autowired EngageProperties engage;
    @Autowired EngageHistory history;
    @Autowired ConnectedRepositories repositories;
    @org.springframework.boot.test.mock.mockito.SpyBean ReviewGitHubLinks links;
    @Autowired ReviewOutcomeInbox inbox;
    @Autowired ReviewOutbox outbox;
    @Autowired ReviewSignatures signatures;
    @MockBean ReviewDelivery delivery;
    @MockBean ReviewRuntimeClient runtime;
    @MockBean ConnectedGitHub github;
    @Autowired UserRepository users;
    @Autowired ProductProfileRepository products;
    @Autowired ScanSourceRepository sources;
    @Autowired ScanRunRepository runs;
    @Autowired ToolRunRepository tools;
    @Autowired ScannerEvidenceItemRepository items;
    @Autowired NormalizedFindingRepository findings;
    @Autowired ScannerRiskLifecycleService lifecycle;
    @Autowired ScannerRiskThreadRepository risks;
    @Autowired com.produs.catalog.CatalogCoreSeedService catalog;
    @Autowired com.produs.catalog.ServiceModuleRepository modules;

    private User owner;
    private Map<String, Object> approval;
    private Map<String, Object> grant;
    private String ref;
    private String evidence;
    private String deadline;
    private static final String REVIEWS = "/api/scanner/reviews";

    @org.junit.jupiter.api.BeforeAll
    static void migrate(@Autowired JdbcTemplate db) {
        ReviewSchema.engineeringAreas(db);
        new org.springframework.jdbc.datasource.init.ResourceDatabasePopulator(
                new org.springframework.core.io.ClassPathResource("db/changelog/V075__repository_chat.sql"))
                .execute(db.getDataSource());
    }

    @BeforeEach
    void createSnapshot() throws Exception {
        engage.setPrivateRepositoryId(null);
        config.setRepositoryChatSkill(null);
        config.setRepositoryChatCatalog(List.of());
        config.setRepositoryChatPublished(false);
        config.setGithubCredentialsFile(null);
        config.setGithubGrantDirectory(null);
        config.setAdaptiveFollowUps(false);
        config.setAdaptiveDiscovery(false);
        config.setTrackOnlyChat(false);
        config.setTrackedChatModel(CodexReadiness.MODEL);
        config.setSkillStudioEnabled(false);
        db.update("delete from review_skill_studio");
        config.setOwnerEvidenceEnabled(false);
        config.setExtendedRepositoryReview(false);
        config.setConnectedRepositories(false);
        config.setSyntheticScanId(null);
        config.setSourceScanId(null);
        config.setRepository(null);
        config.setSourceProductId(null);
        config.setSourceOwnerId(null);
        config.setSourceRoot(Path.of("/review/input"));
        config.setCodexSnapshot(null);
        config.setPilotId(null);
        config.setSyntheticEvidenceIds(List.of());
        when(runtime.target()).thenReturn("test-target");
        config.setStartsEnabled(true);
        config.setDeliveryEnabled(true);
        db.update("delete from review_grants");
        db.update("delete from review_pilot_budget");
        db.update("delete from review_response_usage");
        db.update("delete from review_pilot_calls");
        worker.executeNext();
        owner = users.save(User.builder().role(User.UserRole.PRODUCT_OWNER).email(UUID.randomUUID() + "@example.invalid").build());
        var product = new ProductProfile();
        product.setOwner(owner);
        product.setName("Booking");
        products.save(product);
        var source = new ScanSource();
        source.setOwner(owner);
        source.setProductProfile(product);
        source.setCreatedBy(owner);
        source.setDisplayName("CI");
        sources.save(source);
        var scan = new ScanRun();
        scan.setScanSource(source);
        scan.setRequestedBy(owner);
        scan.setProductProfile(product);
        scan.setStatus(ScanRun.RunStatus.COMPLETED);
        runs.save(scan);
        var tool = new ToolRun();
        tool.setScanRun(scan);
        tool.setToolName("private tool");
        tool.setStatus(ToolRun.ToolStatus.COMPLETED);
        tool.setNormalizedCount(1);
        tools.save(tool);
        var item = addFinding(tool, scan, product, "private");

        approval = Map.of("productId", product.getId(), "scanId", scan.getId(),
                "evidenceIds", List.of(item.getId()), "approveReadOnlyReview", true);
        grant = object(mvc.perform(as(owner, post(OWNER)).contentType("application/json").content(json(approval)))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsByteArray());
        ref = (String) grant.get("reviewGrantRef");
        evidence = (String) ((List<?>) grant.get("evidenceScope")).getFirst();
        deadline = Instant.now().plusSeconds(900).toString();
    }

    private ScannerEvidenceItem addFinding(ToolRun tool, ScanRun scan, ProductProfile product, String fingerprint) {
        var item = new ScannerEvidenceItem();
        item.setToolRun(tool);
        item.setScanRun(scan);
        item.setProductProfile(product);
        item.setTitle("private title");
        item.setSource("private source");
        item.setSummary("private text that must not be transmitted");
        item.setCreatedBy(owner);
        items.save(item);
        var finding = new NormalizedFinding();
        finding.setProductProfile(product);
        finding.setScanRun(scan);
        finding.setToolRun(tool);
        finding.setEvidenceItem(item);
        finding.setFingerprint(fingerprint);
        finding.setTitle("private");
        finding.setDescription("private");
        finding.setSourceTool("private");
        finding.setSeverity(NormalizedFinding.FindingSeverity.HIGH);
        findings.save(finding);
        item.setFinding(finding);
        return items.save(item);
    }

    private Map<String, Object> selection() {
        var request = new HashMap<>(approval);
        request.put("requestId", UUID.randomUUID());
        return request;
    }

    private Map<String, Object> startReview(Map<String, Object> request) throws Exception {
        return object(mvc.perform(as(owner, post(REVIEWS)).contentType("application/json").content(json(request)))
                .andExpect(status().isAccepted()).andReturn().getResponse().getContentAsByteArray());
    }

    @Test
    void ownerApprovalAndRecoveryUseOneGrantEvenAfterLostReceipt() throws Exception {
        var request = selection();
        mvc.perform(as(owner, get(REVIEWS).param("productId", request.get("productId").toString())))
                .andExpect(status().isOk()).andExpect(jsonPath("$.choices[0].severity").value("HIGH"))
                .andExpect(jsonPath("$.recent").isEmpty());
        request.put("approveReadOnlyReview", false);
        mvc.perform(as(owner, post(REVIEWS)).contentType("application/json").content(json(request)))
                .andExpect(status().isForbidden());
        mvc.perform(as(owner, post(REVIEWS + "/" + ref + "/recover"))).andExpect(status().isForbidden());
        verify(runtime, never()).start(any());
        request.put("approveReadOnlyReview", true);
        var summary = Map.<String,Object>of("runId", "run", "status", "RUNNING", "revision", 1, "unknown", "private");
        when(runtime.start(any())).thenThrow(ReviewRuntimeClient.unavailable()).thenReturn(summary);
        mvc.perform(as(owner, post(REVIEWS)).contentType("application/json").content(json(request)))
                .andExpect(status().isBadGateway());
        var first = startReview(request);
        String path = REVIEWS + "/" + first.get("ref");
        assertThat(first).containsEntry("started", true).doesNotContainKeys("runId", "unknown");
        when(runtime.status("run")).thenReturn(summary);
        assertThat(startReview(request)).containsEntry("ref", first.get("ref"));
        verify(runtime, times(2)).start(argThat(g -> g.grantRef().equals(first.get("ref"))));
        assertThat(count("review_grants")).isEqualTo(2); // includes the separate pilot grant
        request.put("scanId", UUID.randomUUID());
        mvc.perform(as(owner, post(REVIEWS)).contentType("application/json").content(json(request)))
                .andExpect(status().isConflict());
        var other = users.save(User.builder().role(User.UserRole.ADMIN).email(UUID.randomUUID()+"@example.invalid").build());
        mvc.perform(as(other, get(path))).andExpect(status().isForbidden());
        mvc.perform(as(other, get(REVIEWS).param("productId", request.get("productId").toString())))
                .andExpect(status().isForbidden());
        for (var suffix : List.of("/input", "/cancel", "/recover"))
            mvc.perform(as(other, post(path + suffix)).contentType("application/json").content("{}"))
                    .andExpect(status().isForbidden());
        db.update("update tool_runs set normalized_count=3 where scan_run_id=?", approval.get("scanId"));
        mvc.perform(as(owner, get(path))).andExpect(status().isForbidden());
        verify(runtime, times(1)).status(any());
    }

    @Test
    void ownerControlsUseRuntimeRevisionAndDoNotClaimSuccessfulCancellation() throws Exception {
        when(runtime.start(any())).thenReturn(Map.of("runId","run", "status","WAITING_FOR_INPUT",
                "revision",4,"inputRequestId","q1","questions", List.of("Which area?")));
        var review = startReview(selection());
        assertThat(review).containsEntry("inputRequestId","q1").containsEntry("revision",4);
        var path = REVIEWS + "/" + review.get("ref");
        config.setStartsEnabled(false);
        when(runtime.input("run", 3, "q1", "Bookings")).thenThrow(conflict());
        when(runtime.input("run", 4, "q1", "Bookings")).thenReturn(Map.of("runId","run","status","RUNNING","revision",5));
        for (int revision : List.of(3,4))
            mvc.perform(as(owner, post(path + "/input")).contentType("application/json")
                    .content(json(Map.of("expectedRevision",revision,"inputRequestId","q1","answer","Bookings"))))
                    .andExpect(status().is(revision == 3 ? 409 : 202));
        when(runtime.cancel("run",5)).thenReturn(Map.of("runId","run","status","RUNNING","revision",6,
                "stop","CANCEL_REQUESTED","remoteCancellation","unconfirmed"));
        mvc.perform(as(owner, post(path + "/cancel")).contentType("application/json").content("{\"expectedRevision\":5}"))
                .andExpect(status().isAccepted()).andExpect(jsonPath("$.stopping").value(true))
                .andExpect(jsonPath("$.cancelRequested").value(true))
                .andExpect(jsonPath("$.stopUnconfirmed").value(true))
                .andExpect(jsonPath("$.outcome").doesNotExist());
        when(runtime.status("run")).thenReturn(Map.of("runId","run","status","RUNNING","revision",7,
                "stop","EVENT_GAP")).thenThrow(ReviewRuntimeClient.unavailable());
        mvc.perform(as(owner, get(path))).andExpect(status().isOk()).andExpect(jsonPath("$.cancelRequested").value(false));
        mvc.perform(as(owner, get(path))).andExpect(status().isOk()).andExpect(jsonPath("$.offline").value(true));
        mvc.perform(as(owner, delete(OWNER + "/" + review.get("ref")))).andExpect(status().isOk());
        mvc.perform(as(owner, get(path))).andExpect(status().isForbidden());
    }

    @Test
    void replayRequiresMatchingRunAndReconcilesCallbackWithReceipt() throws Exception {
        when(runtime.start(any())).thenAnswer(call -> {
            ReviewGrants.Grant saved = call.getArgument(0);
            ref = saved.grantRef();
            grant = Map.of("snapshotRef", saved.snapshotRef());
            evidence = "e-" + hash(ref + ":" + ((List<?>) approval.get("evidenceIds")).getFirst()).substring(0,32);
            commands.execute(ReviewTool.START, start());
            worker.executeNext();
            return Map.of("runId", "run", "status","RUNNING", "revision",1);
        });
        String path = REVIEWS + "/" + startReview(selection()).get("ref");
        var wrong = proposal(1, "provisional");
        wrong.put("reviewGrantRef", "other");
        when(runtime.events("run","")).thenReturn(Map.of("runId","run","cursor","c1","events",List.of(wrong)));
        mvc.perform(as(owner, post(path + "/recover"))).andExpect(status().isConflict());
        assertThat(count("review_outputs")).isZero();
        mvc.perform(signed(OUTPUT, proposal(1,"provisional"))).andExpect(status().isAccepted());
        var last = output("final","end");
        last.put("status","partial");
        last.put("coverage",List.of(evidence));
        last.put("gaps",List.of("Missing context"));
        last.put("proposals",List.of(Map.of("id","p","revision",2)));
        when(runtime.events("run","")).thenReturn(Map.of("runId","run","cursor","end","events",
                List.of(proposal(1,"provisional"), proposal(2,"revised"), last)));
        for (int i = 0; i < 2; i++)
            mvc.perform(as(owner, post(path + "/recover"))).andExpect(status().isOk())
                    .andExpect(jsonPath("$.timeline.length()").value(3))
                    .andExpect(jsonPath("$.timeline[1].status").value("revised"))
                    .andExpect(jsonPath("$.outcome").value("partial"));
        assertThat(count("review_outputs")).isEqualTo(3);
    }

    @Test
    void noAdmissionUntilPrivateWorkerAndDeliveryAreReady() throws Exception {
        db.update("update review_workers set last_seen=0");
        mvc.perform(signed(AUTH, authorization())).andExpect(status().isServiceUnavailable());
        assertThatThrownBy(() -> commands.execute(ReviewTool.START, start())).hasMessageContaining("503");
        worker.executeNext();
        config.setDeliveryEnabled(false);
        mvc.perform(signed(AUTH, authorization())).andExpect(status().isServiceUnavailable());
        assertThat(count("review_commands")).isZero();
    }

    @Test
    void mcpConnectionIsIsolatedAndMapsReceiptsDirectly() throws Exception {
        String list = json(Map.of("jsonrpc", "2.0", "id", 1, "method", "tools/list"));
        mvc.perform(post("/mcp").header("X-MCP-API-KEY", MCP).contentType("application/json").content(list))
                .andExpect(status().isOk()).andExpect(jsonPath("$.result.tools.length()").value(4))
                .andExpect(jsonPath("$.result.tools[0].name").value("produs.review.start"))
                .andExpect(jsonPath("$.result.tools[2].annotations.readOnlyHint").value(true));
        var params = Map.of("name", "produs.review.start", "arguments", start(), "_meta", Map.of("progressToken", "abc"));
        String call = json(Map.of("jsonrpc", "2.0", "id", "request", "method", "tools/call", "params", params));
        mvc.perform(post("/mcp").header("X-MCP-API-KEY", "ordinary").contentType("application/json").content(call))
                .andExpect(status().isOk()).andExpect(jsonPath("$.result.isError").value(true));
        assertThat(count("review_commands")).isZero();
        mvc.perform(post("/mcp").header("X-MCP-API-KEY", MCP).contentType("application/json").content(call))
                .andExpect(status().isOk()).andExpect(jsonPath("$.result.structuredContent.status").value("accepted"))
                .andExpect(jsonPath("$.result.structuredContent.jobRevision").value(1))
                .andExpect(jsonPath("$.result.structuredContent.commandId").value("start"))
                .andExpect(jsonPath("$.result.structuredContent.jobId").isString());
        var stream = mvc.perform(post("/mcp").header("X-MCP-API-KEY", MCP).contentType("application/json")
                        .header("MCP-Protocol-Version", "2025-06-18").accept("application/json", "text/event-stream")
                        .content(call)).andExpect(status().isOk()).andReturn().getResponse();
        var frames = stream.getContentAsString().lines().filter(line -> line.startsWith("data: "))
                .map(line -> object(line.substring(6))).toList();
        assertThat(frames).hasSize(2);
        assertThat(frames.getFirst()).containsEntry("method", "notifications/progress").doesNotContainKey("result");
        assertThat(((Map<?, ?>) frames.getFirst().get("params")).get("progressToken")).isEqualTo("abc");
        assertThat(frames.getLast()).containsEntry("id", "request").containsKey("result").doesNotContainKey("params");
        assertThat(count("review_commands")).isOne();
    }

    @Test
    void ownerAndSignedGrantAreBothRequiredOnEachCheck() throws Exception {
        User other = users.save(User.builder().role(User.UserRole.PRODUCT_OWNER).email(UUID.randomUUID() + "@example.invalid").build());
        mvc.perform(post(OWNER).contentType("application/json").content(json(approval))).andExpect(status().isForbidden());
        mvc.perform(as(other, post(OWNER)).contentType("application/json").content(json(approval))).andExpect(status().isForbidden());
        mvc.perform(as(other, get(OWNER + "/" + ref))).andExpect(status().isForbidden());
        var signed = signed(AUTH, authorization());
        var authorized = object(mvc.perform(signed).andExpect(status().isOk())
                .andReturn().getResponse().getContentAsByteArray());
        assertThat(authorized).containsExactlyInAnyOrderEntriesOf(Map.of("authorized", true,
                "specialistId", "repository-review", "reviewGrantRef", ref, "snapshotRef", grant.get("snapshotRef"),
                "evidenceScope", grant.get("evidenceScope"), "expiresAt", grant.get("expiresAt")));
        mvc.perform(signed).andExpect(status().isUnauthorized());
        var old = authorization();
        old.put("version", 1);
        mvc.perform(signed(AUTH, old)).andExpect(status().isBadRequest());
        for (String field : authorization().keySet()) {
            var missing = authorization();
            missing.remove(field);
            mvc.perform(signed(AUTH, missing)).andExpect(status().isBadRequest());
        }
        for (String profile : List.of("not_a_profile", "UPPERCASE", "a".repeat(49))) {
            var malformed = authorization();
            malformed.put("specialistId", profile);
            mvc.perform(signed(AUTH, malformed)).andExpect(status().isBadRequest());
        }
        for (String key : List.of("workerCapabilities", "workerCapability", "requiredCapability",
                "workerMethodMapDigest", "bindingRef", "evidenceScope", "mode")) {
            var mixed = authorization();
            mixed.put(key, "unexpected");
            mvc.perform(signed(AUTH, mixed)).andExpect(status().isBadRequest());
        }
        assertThat(grants.lock(ref).methodDigest()).isNull();
        mvc.perform(signed(AUTH, authorization()).content("{}")).andExpect(status().isUnauthorized());
        mvc.perform(signed(AUTH, authorization(), WORKER, Instant.now())).andExpect(status().isUnauthorized());
        mvc.perform(signed(AUTH, authorization(), RUNTIME, Instant.now().minusSeconds(360))).andExpect(status().isUnauthorized());
        mvc.perform(signed(AUTH, authorization()).queryParam("url", "bad")).andExpect(status().isUnauthorized());
        mvc.perform(signed(AUTH, Map.of("oversize", "x".repeat(MAX_BODY)))).andExpect(status().isPayloadTooLarge());
        for (String key : List.of("reviewGrantRef", "snapshotRef", "bindingId", "applicationSubject", "specialistId")) {
            var bad = authorization();
            bad.put(key, "foreign");
            mvc.perform(signed(AUTH, bad)).andExpect(status().isForbidden());
        }
        commands.execute(ReviewTool.START, start());
        mvc.perform(as(owner, delete(OWNER + "/" + ref))).andExpect(status().isOk());
        mvc.perform(signed(AUTH, authorization())).andExpect(status().isForbidden());
        mvc.perform(signed(OUTPUT, proposal(1, "provisional"))).andExpect(status().isForbidden());
        assertThatThrownBy(() -> commands.execute(ReviewTool.STATUS, args("lookup"))).isInstanceOf(ResponseStatusException.class);
        worker.executeNext();
        assertThat(count("review_events")).isZero();
    }

    @Test
    void driftAndExpiryFenceWorkerAndMcp() throws Exception {
        commands.execute(ReviewTool.START, start());
        db.update("update tool_runs set normalized_count=2 where scan_run_id=?", approval.get("scanId"));
        mvc.perform(signed(AUTH, authorization())).andExpect(status().isForbidden());
        assertThatThrownBy(() -> commands.execute(ReviewTool.START, start())).isInstanceOf(ResponseStatusException.class);
        worker.executeNext();
        assertThat(count("review_events")).isZero();
        assertThat(db.queryForObject("select job_state from review_grants", String.class)).isEqualTo("failed");
        db.update("update tool_runs set normalized_count=1 where scan_run_id=?", approval.get("scanId"));
        db.update("update review_grants set expires_at=0");
        mvc.perform(signed(AUTH, authorization())).andExpect(status().isForbidden());
    }

    @Test
    void wrongJobGrantDeadlineOrControlFieldsCannotRedirectAnActiveJob() throws Exception {
        var start = commands.execute(ReviewTool.START, start());
        for (String field : List.of("jobId", "reviewGrantRef", "runId", "delegationId", "snapshotRef", "deadline")) {
            var command = steer(start);
            command.put(field, field.equals("deadline") ? Instant.now().plusSeconds(1800).toString() : "foreign");
            assertThatThrownBy(() -> commands.execute(ReviewTool.STEER, command)).hasMessageContaining("403");
        }
        var extra = steer(start);
        extra.put("callbackUrl", "https://untrusted.invalid");
        assertThatThrownBy(() -> commands.execute(ReviewTool.STEER, extra)).hasMessageContaining("400");
        assertThat(count("review_commands")).isOne();
        var progress = output("progress", "c1");
        progress.put("status", "observation");
        mvc.perform(signed(OUTPUT, progress)).andExpect(status().isAccepted());
        progress.put("runId", "foreign");
        mvc.perform(signed(OUTPUT, progress)).andExpect(status().isForbidden());
        assertThat(count("review_outputs")).isOne();
    }

    @Test
    void concurrentStartReconcilesAndSteerChangesEvidenceOnSameJob() throws Exception {
        try (var executor = Executors.newFixedThreadPool(2)) {
            var a = executor.submit(() -> commands.execute(ReviewTool.START, start()));
            var b = executor.submit(() -> commands.execute(ReviewTool.START, start()));
            assertThat(a.get(15, TimeUnit.SECONDS)).isEqualTo(b.get(15, TimeUnit.SECONDS));
        }
        assertThat(count("review_commands")).isOne();
        var status = commands.execute(ReviewTool.STATUS, args("recover"));
        var receipt = commands.execute(ReviewTool.START, start());
        assertThat(status).containsEntry("jobId", receipt.get("jobId")).containsEntry("receipts", List.of(receipt));
        var changed = start();
        changed.put("instruction", "different");
        assertThatThrownBy(() -> commands.execute(ReviewTool.START, changed)).hasMessageContaining("409");
        worker.executeNext();
        var steer = steer(receipt);
        steer.put("evidenceRefs", List.of("foreign"));
        assertThatThrownBy(() -> commands.execute(ReviewTool.STEER, steer)).hasMessageContaining("403");
        var applied = commands.execute(ReviewTool.STEER, steer(receipt));
        assertThat(applied).containsEntry("status", "applied").containsEntry("jobRevision", 2);
        assertThat(commands.execute(ReviewTool.STEER, steer(receipt))).isEqualTo(applied);
        var stale = steer(receipt);
        stale.put("commandId", "stale");
        assertThat(commands.execute(ReviewTool.STEER, stale)).containsEntry("status", "stale");
        var duplicate = steer(receipt);
        duplicate.put("commandId", "duplicate-queued");
        duplicate.put("expectedJobRevision", 2);
        duplicate.put("instruction", "Please check those details again");
        assertThat(commands.execute(ReviewTool.STEER, duplicate))
                .containsEntry("status", "already_applied").containsEntry("jobRevision", 2);
        worker.executeNext();
        duplicate.put("commandId", "duplicate-observed");
        var duplicateReceipt = commands.execute(ReviewTool.STEER, duplicate);
        assertThat(duplicateReceipt).containsEntry("status", "already_applied").containsEntry("jobRevision", 2);
        assertThat(commands.execute(ReviewTool.STEER, duplicate)).isEqualTo(duplicateReceipt);
        var lookup = args("lookup");
        lookup.put("lookupCommandId", "steer");
        lookup.put("fromSequence", 2);
        var replay = commands.execute(ReviewTool.STATUS, lookup);
        assertThat(replay).containsEntry("receipts", List.of(applied)).containsEntry("eventWatermark", 2)
                .containsEntry("jobState", "running");
        assertThat(json(replay.get("events"))).contains("severity=HIGH", evidence, "\"sequence\":2").doesNotContain("private");
        db.update("update review_grants set next_step=0");
        worker.executeNext();
        stale.put("commandId", "late");
        stale.put("expectedJobRevision", 2);
        assertThat(commands.execute(ReviewTool.STEER, stale)).containsEntry("status", "rejected");
        assertThat(commands.execute(ReviewTool.STATUS, lookup)).containsEntry("jobState", "completed")
                .containsEntry("eventWatermark", 3).containsEntry("jobId", receipt.get("jobId"));
    }

    @Test
    void earlyManagerFinalReportsTheLocalStopOnceEvenIfReplayed() throws Exception {
        commands.execute(ReviewTool.START, start());
        worker.executeNext();
        var partial = output("final","finish-early");
        partial.put("status","partial");
        mvc.perform(signed(OUTPUT,partial)).andExpect(status().isAccepted());
        mvc.perform(signed(OUTPUT,partial)).andExpect(status().isAccepted())
                .andExpect(jsonPath("$.disposition").value("duplicate"));
        worker.executeNext();
        var status = commands.execute(ReviewTool.STATUS, args("confirm"));
        assertThat(status).containsEntry("jobState","cancelled").containsEntry("eventWatermark",2);
        assertThat(json(status.get("events"))).contains("\"type\":\"cancelled\"");
        assertThat(count("review_events")).isEqualTo(2);
    }

    @Test
    void cancellationFencesWorkAndReplaysDuringDrain() {
        var start = commands.execute(ReviewTool.START, start());
        config.setStartsEnabled(false);
        assertThat(commands.execute(ReviewTool.START, start())).isEqualTo(start);
        var cancel = args("stop");
        cancel.put("reason", "owner stopped");
        var receipt = commands.execute(ReviewTool.CANCEL, cancel);
        assertThat(receipt).containsEntry("status", "cancelled");
        assertThat(commands.execute(ReviewTool.CANCEL, cancel)).isEqualTo(receipt);
        worker.executeNext();
        assertThat(count("review_events")).isOne();
        assertThat(commands.execute(ReviewTool.STEER, steer(start))).containsEntry("status", "rejected");
    }

    @Test
    void lateObservationAdviceDoesNotBlockCancellationOrAllowFalseSuccess() throws Exception {
        commands.execute(ReviewTool.START, start());
        worker.executeNext();
        db.update("update review_grants set job_state='failed',next_step=null,watermark=2 where grant_ref=?",ref);
        var late = proposal(1,"provisional");
        mvc.perform(signed(OUTPUT,late)).andExpect(status().isConflict());
        db.update("update review_events set delivery='stored',receipt_id='receipt',due_at=null where grant_ref=? and seq=1",ref);
        mvc.perform(signed(OUTPUT,late)).andExpect(status().isAccepted());
        var outcome = output("final","c2");
        outcome.put("status","completed");
        outcome.put("coverage",List.of(evidence));
        outcome.put("gaps",List.of());
        outcome.put("proposals",List.of(Map.of("id","p","revision",1)));
        mvc.perform(signed(OUTPUT,outcome)).andExpect(status().isConflict());
        outcome.put("status","cancelled");
        outcome.put("coverage",List.of());
        outcome.put("gaps",List.of("Cancelled"));
        mvc.perform(signed(OUTPUT,outcome)).andExpect(status().isAccepted());
        assertThat(grants.lock(ref).outcome()).isEqualTo("cancelled");
        assertThat(grants.lock(ref).jobState()).isEqualTo("failed");
        mvc.perform(signed(OUTPUT,proposal(2,"revised"))).andExpect(status().isConflict());
    }

    @Test
    void signedOutputsAreOrderedIdempotentAndNeverPublish() throws Exception {
        commands.execute(ReviewTool.START, start());
        worker.executeNext();
        var one = proposal(1, "provisional");
        var bad = proposal(1, "provisional");
        bad.put("evidenceRefs", List.of("foreign"));
        mvc.perform(signed(OUTPUT, bad)).andExpect(status().isForbidden());
        mvc.perform(signed(OUTPUT, one)).andExpect(status().isAccepted());
        mvc.perform(signed(OUTPUT, one)).andExpect(status().isAccepted()).andExpect(jsonPath("$.disposition").value("duplicate"));
        mvc.perform(signed(OUTPUT, proposal(3, "withdrawn"))).andExpect(status().isConflict());
        one.put("summary", "changed");
        mvc.perform(signed(OUTPUT, one)).andExpect(status().isConflict());
        mvc.perform(signed(OUTPUT, proposal(2, "withdrawn"))).andExpect(status().isAccepted());
        var outcome = output("final", "c4");
        outcome.put("status", "completed");
        outcome.put("coverage", List.of(evidence));
        outcome.put("gaps", List.of());
        outcome.put("proposals", List.of(Map.of("id", "p", "revision", 2)));
        mvc.perform(signed(OUTPUT, outcome)).andExpect(status().isConflict());
        db.update("update review_grants set next_step=0");
        worker.executeNext();
        var missingRevision = new HashMap<>(outcome);
        missingRevision.remove("proposals");
        mvc.perform(signed(OUTPUT, missingRevision)).andExpect(status().isConflict());
        db.update("update review_grants set deadline=0 where grant_ref=?",ref);
        mvc.perform(signed(OUTPUT, outcome)).andExpect(status().isConflict());
        db.update("update review_grants set deadline=? where grant_ref=?",Instant.parse(deadline).toEpochMilli(),ref);
        mvc.perform(signed(OUTPUT, outcome)).andExpect(status().isAccepted());
        db.update("update review_grants set deadline=0 where grant_ref=?",ref);
        mvc.perform(signed(OUTPUT, outcome)).andExpect(status().isAccepted()).andExpect(jsonPath("$.disposition").value("duplicate"));
        mvc.perform(signed(OUTPUT, proposal(3, "revised"))).andExpect(status().isConflict());
        mvc.perform(as(owner, get(OWNER + "/" + ref).param("after", "1"))).andExpect(status().isOk())
                .andExpect(jsonPath("$.outputs[0].output.status").value("withdrawn"))
                .andExpect(jsonPath("$.outcome").value("completed"));
        assertThat(count("review_outputs")).isEqualTo(3);
        assertThat(findings.findByScanRunIdOrderBySeverityDescCreatedAtDesc((UUID) approval.get("scanId")))
                .singleElement().extracting(NormalizedFinding::getStatus).isEqualTo(NormalizedFinding.FindingStatus.OPEN);
    }

    @Test
    void outboxRetriesSameBodyAndMatchesReceipts() {
        commands.execute(ReviewTool.START, start());
        worker.executeNext();
        var body = db.queryForObject("select payload from review_events", String.class).getBytes(UTF_8);
        var event = object(body);
        var eventId = (String) event.get("eventId");
        assertThat(event).containsEntry("reviewGrantRef", ref).containsEntry("snapshotRef", grant.get("snapshotRef"));
        var headers = signatures.signEvent(body);
        assertThat(headers.get(ReviewSignatures.SIGNATURE)).isEqualTo(ReviewSignatures.sign(WORKER, "POST",
                "/api/worker-runs/v1/bindings/pilot/events", headers.get(ReviewSignatures.TIMESTAMP),
                headers.get(ReviewSignatures.NONCE), body));
        assertThat(signatures.signEvent(body)).doesNotContainEntry(ReviewSignatures.NONCE, headers.get(ReviewSignatures.NONCE));
        when(delivery.post(eq(eventId), any())).thenReturn(new ReviewDelivery.Result(null, true, 0))
                .thenReturn(new ReviewDelivery.Result("receipt", false, 0));
        config.setDeliveryEnabled(true);
        outbox.deliverNext();
        outbox.deliverNext();
        verify(delivery).post(eq(eventId), aryEq(body));
        db.update("update review_events set due_at=0");
        outbox.deliverNext();
        verify(delivery, times(2)).post(eq(eventId), aryEq(body));
        assertThat(db.queryForObject("select receipt_id from review_events", String.class)).isEqualTo("receipt");
    }

    private final OpenAiEvidenceClient provider = mock(OpenAiEvidenceClient.class);
    private final OpenAiEvidenceClient.Decision decision = new OpenAiEvidenceClient.Decision(1,
            OpenAiEvidenceClient.Reason.SEVERITY, OpenAiEvidenceClient.NextCheck.VERIFY_IMPACT, 90, 20);

    private PilotReviewWorker privateWorker() {
        return new PilotReviewWorker(config, new ScannerProperties(), db, tx, grants, worker, provider);
    }

    private Map<String,Object> beginEvidenceReview() throws Exception {
        approveEvidenceReview(false);
        return commands.execute(ReviewTool.START,start());
    }

    private void approveEvidenceReview(boolean multiple) throws Exception {
        approveEvidenceReview(multiple, false);
    }

    private void approveEvidenceReview(boolean multiple, boolean guidance) throws Exception {
        if (multiple) {
            var original = items.findById((UUID)((List<?>)approval.get("evidenceIds")).getFirst()).orElseThrow();
            var second = addFinding(original.getToolRun(), original.getScanRun(), original.getProductProfile(), "second");
            approval = new HashMap<>(approval);
            approval.put("evidenceIds", List.of(original.getId(), second.getId()));
        }
        config.setOwnerEvidenceEnabled(true);
        config.setPilotId("owner");
        db.update("insert into review_pilot_budget(singleton,pilot_id,binding_id,ceiling_micros) values(1,'owner','pilot',50000)");
        when(provider.ready()).thenReturn(true);
        privateWorker().poll();
        mvc.perform(as(owner,get(REVIEWS).param("productId",approval.get("productId").toString())))
                .andExpect(status().isOk()).andExpect(jsonPath("$.choices.length()").value(multiple ? 2 : 1))
                .andExpect(jsonPath("$.ownerEvidence").value(true)).andExpect(jsonPath("$.syntheticReview").value(false));
        var request = selection();
        mvc.perform(as(owner,post(REVIEWS)).contentType("application/json").content(json(request)))
                .andExpect(status().isForbidden());
        mvc.perform(as(owner,post(OWNER)).contentType("application/json").content(json(approval)))
                .andExpect(status().isForbidden());
        request.put("approveOwnerEvidence",true);
        if (guidance) request.put("approveSecurityGuidance", true);
        when(runtime.start(any())).thenAnswer(call -> {
            ReviewGrants.Grant saved = call.getArgument(0);
            ref = saved.grantRef();
            grant = Map.of("snapshotRef",saved.snapshotRef());
            evidence = grants.verify(saved).ids().keySet().iterator().next();
            return Map.of("runId","run","status","RUNNING","revision",1);
        });
        when(runtime.status("run")).thenReturn(Map.of("runId","run","status","RUNNING","revision",1));
        when(provider.review(anyList(),anyBoolean(),anyString())).thenAnswer(call -> {
            List<OpenAiEvidenceClient.Signal> signals = call.getArgument(0);
            String body = new String(new OpenAiEvidenceClient().request(signals,call.getArgument(1),call.getArgument(2)),UTF_8);
            assertThat(body).contains("OPEN","NONE","SCAN_RESULT").doesNotContain("private","synthetic",ref,evidence);
            return Optional.of(decision);
        });
        startReview(request);
    }

    @Test
    @org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable(named="PRODUS_TEST_CODEX_BIN",matches=".+")
    void oneApprovedSecurityDetailReachesLoomAndOwnerWithoutSourceOrExtraCalls(
            @org.junit.jupiter.api.io.TempDir Path root) throws Exception {
        db.update("update normalized_findings set finding_category='DEPENDENCY_VULNERABILITY' where scan_run_id=?",
                approval.get("scanId"));
        approveEvidenceReview(false, true);
        assertThat(grants.lock(ref).securityGuidance()).isTrue();
        var opening = start();
        opening.put("instruction","Explore the checkout directly.");
        var receipt = commands.execute(ReviewTool.START,opening);
        var instance = privateWorker();
        var session = new CodexSession(Path.of(System.getenv("PRODUS_TEST_CODEX_BIN")),root);
        org.springframework.test.util.ReflectionTestUtils.setField(instance, "evidenceSession",session);
        instance.poll();
        var guidance = steer(receipt);
        verify(provider).review(anyList(),eq(false),eq("Prioritize only the selected saved metadata. State uncertainty."));
        guidance.put("instruction","Continue with the checkout.");
        commands.execute(ReviewTool.STEER,guidance);
        when(provider.parse(any(),eq(1),eq(true))).thenCallRealMethod();
        when(provider.requestOnce(any())).thenAnswer(call -> {
            var body = object((byte[])call.getArgument(0));
            assertThat(body).containsEntry("model",OpenAiEvidenceClient.MODEL).containsEntry("store",false)
                    .containsEntry("max_output_tokens",256).doesNotContainKeys("tools","previous_response_id");
            assertThat(body.get("instructions").toString()).contains("Confidence calibration", "security-risk-review");
            assertThat(object(body.get("input").toString())).containsOnlyKeys("category","savedFinding");
            assertThat(body.toString()).doesNotContain("checkout");
            assertThat(body.get("input").toString()).contains("DEPENDENCY_VULNERABILITY","SCAN_RESULT","OPEN")
                    .doesNotContain("description","title","source","private",ref,evidence,root.toString());
            var advice = Map.of("focus",1,"check","CHECK_RECENCY","reason","LIMITED_CONTEXT",
                    "limitation","Version unconfirmed.","fix","If affected, update the package.",
                    "verification","Check the installed release.");
            var message = Map.of("type","message","role","assistant","status","completed","content",
                    List.of(Map.of("type","output_text","text",json(advice))));
            return Optional.of(json(Map.of("status","completed","model",OpenAiEvidenceClient.MODEL,
                    "usage",Map.of("input_tokens",780,"output_tokens",75),"output",List.of(message))).getBytes(UTF_8));
        });
        instance.poll();
        instance.poll();
        verify(provider,times(1)).requestOnce(any());
        verify(provider,never()).review(anyList(),eq(true),anyString());
        assertThat(json(commands.execute(ReviewTool.STATUS,args("status"))))
                .contains("If affected, update the package.","Version unconfirmed.","Check the installed release.");
        mvc.perform(as(owner,get(REVIEWS+"/"+ref))).andExpect(status().isOk())
                .andExpect(jsonPath("$.evidenceUpdates[1].focus").value(evidence))
                .andExpect(jsonPath("$.evidenceUpdates[1].advice.fix").value("If affected, update the package."))
                .andExpect(jsonPath("$.evidenceUpdates[0].advice").doesNotExist());
        assertThat(count("review_pilot_calls")).isEqualTo(2);
        verifySecurityHandoff();
        db.update("update normalized_findings set finding_category='AUTH_ACCESS_CONTROL' where scan_run_id=?",
                approval.get("scanId"));
        assertThatThrownBy(() -> grants.verify(grants.lock(ref))).hasMessageContaining("403");
    }

    private void verifySecurityHandoff() throws Exception {
        UUID product = (UUID) approval.get("productId");
        var risk = lifecycle.currentProductRisks(product).getFirst();
        var endpoint = REVIEWS + "/" + ref + "/security-fix";
        var body = new HashMap<String,Object>();
        body.put("productId", product);
        body.put("riskId", risk.getId());
        body.put("evidenceId", ((List<?>) approval.get("evidenceIds")).getFirst());
        mvc.perform(as(owner,post(endpoint)).contentType("application/json").content(json(body)))
                .andExpect(status().isConflict());
        var outcome = output("final","done");
        outcome.putAll(Map.of("status","completed","coverage",List.of(evidence),"gaps",List.of()));
        mvc.perform(signed(OUTPUT,outcome)).andExpect(status().isAccepted());
        var stranger = users.save(User.builder().role(User.UserRole.PRODUCT_OWNER)
                .email(UUID.randomUUID() + "@example.invalid").build());
        mvc.perform(as(stranger,post(endpoint)).contentType("application/json").content(json(body)))
                .andExpect(status().isForbidden());
        for (String key : List.of("productId", "riskId", "evidenceId")) {
            var wrong = new HashMap<>(body);
            wrong.put(key, UUID.randomUUID());
            mvc.perform(as(owner,post(endpoint)).contentType("application/json").content(json(wrong)))
                    .andExpect(status().isForbidden());
        }
        assertThat(risks.findById(risk.getId()).orElseThrow().getSavedFix()).isNull();
        var receipt = object(mvc.perform(as(owner,post(endpoint)).contentType("application/json").content(json(body)))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsByteArray());
        mvc.perform(as(owner,post(endpoint)).contentType("application/json").content(json(body)))
                .andExpect(status().isOk()).andExpect(jsonPath("$.fixId").value(receipt.get("fixId")));
        var current = risks.findById(risk.getId()).orElseThrow();
        assertThat(current.getWorkspace()).isNull();
        assertThat(current.getCurrentState()).isEqualTo(risk.getCurrentState());
        assertThat(current.getSavedFix().fix()).isEqualTo("If affected, update the package.");
        mvc.perform(as(owner,get("/api/scanner/products/" + product + "/risks/current")))
                .andExpect(status().isOk()).andExpect(jsonPath("$.groups[0].risks[0].securityFinding").value(true))
                .andExpect(jsonPath("$.groups[0].risks[0].savedFix.verification").value("Check the installed release."))
                .andExpect(jsonPath("$.groups[0].risks[0].savedFix.reviewRef").doesNotExist());
        catalog.seedCoreCatalog();
        var service = modules.findByStableCode("security.api_review").orElseThrow();
        var workspace = object(mvc.perform(as(owner,post("/api/workspaces")).contentType("application/json")
                .content(json(Map.of("productProfileId",product,"name","Booking fixes","status","ACTIVE_DELIVERY"))))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsByteArray());
        var path = "/api/workspaces/" + workspace.get("id");
        mvc.perform(as(owner,put(path+"/findings/"+risk.getId()+"/assignment")).contentType("application/json")
                .content(json(Map.of("serviceModuleId",service.getId(),"addService",true,
                        "expectedUpdatedAt",current.getUpdatedAt().toString()))))
                .andExpect(status().isOk()).andExpect(jsonPath("$.savedFix.id").value(receipt.get("fixId")));
        mvc.perform(as(owner,get(path+"/scanner/risks/current"))).andExpect(status().isOk())
                .andExpect(jsonPath("$.groups[0].risks[0].savedFix.fix").value("If affected, update the package."))
                .andExpect(jsonPath("$.groups[0].risks[0].recommendedModule.id").value(service.getId().toString()));
        current = risks.findById(risk.getId()).orElseThrow();
        verifyFindingCheck(current);
        var verified = "$.groups[*].risks[?(@.id == '" + risk.getId() + "')]";
        mvc.perform(as(owner,get(path+"/scanner/risks/current"))).andExpect(status().isOk())
                .andExpect(jsonPath(verified + ".currentState").value("FIXED_BY_LATEST_SCAN"))
                .andExpect(jsonPath(verified + ".savedFix.id").value(receipt.get("fixId")));
        mvc.perform(as(owner,post(endpoint)).contentType("application/json").content(json(body)))
                .andExpect(status().isConflict());
        current = risks.findById(risk.getId()).orElseThrow();
        current.setCurrentState(ScannerRiskThread.RiskState.RETURNED);
        current.setCurrentFinding(null);
        risks.save(current);
        mvc.perform(as(owner,post(endpoint)).contentType("application/json").content(json(body)))
                .andExpect(status().isConflict());
        assertThat(current.currentFix()).isNull();
        assertThat(count("review_pilot_calls")).isEqualTo(2);
    }

    @Test
    void fixVerificationRequiresCompletedMatchingCoverage() {
        verifyFindingCheck(lifecycle.currentProductRisks((UUID) approval.get("productId")).getFirst());
    }

    private void verifyFindingCheck(ScannerRiskThread current) {
        var baseline = runs.findById((UUID) approval.get("scanId")).orElseThrow();
        var original = tools.findByScanRunIdOrderByCreatedAtAsc(baseline.getId()).getFirst();
        original.setToolKey("fixture");
        tools.save(original);
        lifecycle.markRiskReadyToCheck(current);

        var report = new ScanRun();
        report.setScanSource(baseline.getScanSource());
        report.setRequestedBy(owner);
        report.setProductProfile(baseline.getProductProfile());
        report.setComparisonBaseRunId(baseline.getId());
        report.setStatus(ScanRun.RunStatus.COMPLETED);
        runs.save(report);
        var check = new ToolRun();
        check.setScanRun(report);
        check.setToolName("Fixture");
        check.setToolKey("fixture");
        check.setStatus(ToolRun.ToolStatus.FAILED);
        tools.save(check);
        assertNotVerified(report, current);
        check.setStatus(ToolRun.ToolStatus.COMPLETED);
        check.setToolKey("other");
        tools.save(check);
        assertNotVerified(report, current);
        check.setToolKey("fixture");
        tools.save(check);
        report.setBranchRef("another-branch");
        assertNotVerified(report, current);
        report.setBranchRef(null);
        report.setScanPlan(json(Map.of("intent","CHECK_FIXES","findingIds",List.of(UUID.randomUUID()))));
        assertNotVerified(report, current);

        report.setScanPlan(json(Map.of("intent","CHECK_FIXES","findingIds",List.of(current.getCurrentFinding().getId()))));
        runs.save(report);
        lifecycle.syncCompletedRun(report);
        assertThat(lifecycle.compareRun(report).fixed()).hasSize(1);
        assertThat(risks.findById(current.getId()).orElseThrow().getCurrentState())
                .isEqualTo(ScannerRiskThread.RiskState.FIXED_BY_LATEST_SCAN);
    }

    private void assertNotVerified(ScanRun report, ScannerRiskThread current) {
        lifecycle.syncCompletedRun(report);
        var comparison = lifecycle.compareRun(report);
        assertThat(comparison.complete()).isFalse();
        assertThat(comparison.fixed()).isEmpty();
        assertThat(risks.findById(current.getId()).orElseThrow().getCurrentState())
                .isEqualTo(ScannerRiskThread.RiskState.READY_TO_CHECK);
    }

    @Test
    void bothEvidenceCallsMustFitBeforeAdmissionEvenIfFundsChangeAfterApproval() throws Exception {
        approveEvidenceReview(false);
        db.update("update review_pilot_budget set reserved_micros=25000");
        assertThat(grants.available(ReviewProperties.Mode.EVIDENCE)).isFalse();
        assertThatThrownBy(() -> commands.execute(ReviewTool.START,start())).hasMessageContaining("503");
        assertThat(grants.lock(ref).jobId()).isNull();
        privateWorker().poll();
        verify(provider,never()).review(anyList(),anyBoolean(),anyString());
        assertThat(count("review_pilot_calls")).isZero();
        assertThat(db.queryForObject("select reserved_micros from review_pilot_budget",Integer.class)).isEqualTo(25000);
    }

    @Test
    void oneDetailPerEvidenceJobEvenWithDisjointReferencesAndRestarts() throws Exception {
        approveEvidenceReview(true);
        var scope = List.copyOf(grants.verify(grants.lock(ref)).ids().keySet());
        assertThatThrownBy(() -> commands.execute(ReviewTool.START,start())).hasMessageContaining("403");
        var request = start();
        request.put("evidenceScope",scope);
        var receipt = commands.execute(ReviewTool.START,request);
        assertThat(commands.execute(ReviewTool.START,request)).isEqualTo(receipt);
        assertThat(db.queryForObject("select reserved_micros from review_pilot_budget",Integer.class)).isEqualTo(50000);
        privateWorker().poll();
        mvc.perform(as(owner,get(REVIEWS+"/"+ref))).andExpect(status().isOk())
                .andExpect(jsonPath("$.prioritizedCount").value(2)).andExpect(jsonPath("$.detailCount").value(0));
        var other = steer(receipt);
        other.put("commandId","both");
        other.put("evidenceRefs",scope);
        assertThat(commands.execute(ReviewTool.STEER,other)).containsEntry("status","rejected");
        var applied = commands.execute(ReviewTool.STEER,steer(receipt));
        assertThat(applied).containsEntry("status","applied");
        other.put("commandId","another");
        other.put("evidenceRefs",List.of(scope.getLast()));
        other.put("expectedJobRevision",2);
        assertThat(commands.execute(ReviewTool.STEER,other)).containsEntry("status","rejected");
        privateWorker().poll();
        assertThat(commands.execute(ReviewTool.STEER,steer(receipt))).isEqualTo(applied);
        privateWorker().poll();
        verify(provider).review(argThat(list -> list.size()==2),eq(false),eq("opaque"));
        verify(provider).review(argThat(list -> list.size()==1),eq(true),eq("opaque"));
        assertThat(count("review_pilot_calls")).isEqualTo(2);
        assertThat(db.queryForObject("select reserved_micros from review_pilot_budget",Integer.class)).isEqualTo(50000);
        assertThat(db.queryForObject("select sum(reserved_micros) from review_pilot_calls",Integer.class)).isEqualTo(50000);
        var replay = commands.execute(ReviewTool.STATUS,args("status"));
        assertThat(replay).containsEntry("coverage",scope).containsEntry("eventWatermark",3);
        var events = (List<?>) replay.get("events");
        assertThat(events.stream().map(event -> ((Map<?,?>)event).get("type").toString()).toList())
                .containsExactly("observation","observation","completed");
        assertThat(json(events.get(1))).contains(evidence).doesNotContain(scope.getLast());
        var outcome = output("final","done");
        outcome.put("summary","Verify repeat delivery before approving a fix.");
        outcome.putAll(Map.of("status","completed","coverage",scope,"gaps",List.of()));
        mvc.perform(signed(OUTPUT,outcome)).andExpect(status().isAccepted());
        mvc.perform(as(owner,get(REVIEWS+"/"+ref))).andExpect(status().isOk())
                .andExpect(jsonPath("$.outcome").value("completed"))
                .andExpect(jsonPath("$.prioritizedCount").value(2)).andExpect(jsonPath("$.detailCount").value(1));
        var product=(UUID)approval.get("productId");
        var review=UUID.fromString(ref);
        assertThat(observations.identity(owner,product,review,1,0)).hasSize(64);
        assertThatThrownBy(()->observations.identity(owner,UUID.randomUUID(),review,1,0)).isInstanceOf(RuntimeException.class);
        assertThatThrownBy(()->observations.identity(owner,product,review,2,0)).isInstanceOf(RuntimeException.class);
        assertThatThrownBy(()->observations.assessmentIdentity(owner,product,review,0)).isInstanceOf(RuntimeException.class);
        db.update("update review_grants set expires_at=? where grant_ref=?",System.currentTimeMillis()-1,ref);
        assertThat(observations.assessmentIdentity(owner,product,review,0)).hasSize(64);
        assertThatThrownBy(()->observations.identity(owner,product,review,1,0)).isInstanceOf(RuntimeException.class);
        assertThatThrownBy(()->observations.assessmentIdentity(owner,UUID.randomUUID(),review,0)).isInstanceOf(RuntimeException.class);
        assertThatThrownBy(()->observations.assessmentIdentity(owner,product,review,1)).isInstanceOf(RuntimeException.class);
        db.update("update review_grants set revoked=true where grant_ref=?",ref);
        assertThatThrownBy(()->observations.assessmentIdentity(owner,product,review,0)).isInstanceOf(RuntimeException.class);
    }

    @Test
    void restartAfterDetailCommitOnlyPublishesTheMissingTerminal() throws Exception {
        var receipt = beginEvidenceReview();
        privateWorker().poll();
        commands.execute(ReviewTool.STEER,steer(receipt));
        var interrupted = spy(new ReviewEvents(grants, config, db));
        doThrow(new IllegalStateException("interrupted terminal")).when(interrupted)
                .append(any(ReviewGrants.Grant.class),eq("completed"),anyString(),anyList());
        var instance = new PilotReviewWorker(config, new ScannerProperties(), db, tx, grants, interrupted, provider);
        assertThatThrownBy(instance::poll).hasMessageContaining("interrupted terminal");
        assertThat(grants.lock(ref).watermark()).isEqualTo(2);
        assertThat(grants.lock(ref).jobState()).isEqualTo("running");
        assertThat(grants.evidenceProgress(grants.lock(ref)).detailed()).isOne();
        privateWorker().poll();
        assertThat(grants.lock(ref).watermark()).isEqualTo(3);
        assertThat(grants.lock(ref).jobState()).isEqualTo("completed");
        verify(provider,times(2)).review(anyList(),anyBoolean(),anyString());
    }

    @Test
    void missingDetailPreservesPrioritiesButNeverCompletes() throws Exception {
        beginEvidenceReview();
        privateWorker().poll();
        assertThat(db.queryForObject("select next_step from review_grants where grant_ref=?",Long.class,ref))
                .isGreaterThan(System.currentTimeMillis()+50_000);
        db.update("update review_grants set next_step=0 where grant_ref=?",ref);
        privateWorker().poll();
        var status = commands.execute(ReviewTool.STATUS,args("read"));
        assertThat(status).containsEntry("jobState","failed").containsEntry("coverage",List.of());
        verify(provider,never()).review(anyList(),eq(true),anyString());
        var outcome = output("final","done");
        outcome.putAll(Map.of("status","completed","coverage",List.of(evidence),"gaps",List.of()));
        mvc.perform(signed(OUTPUT,outcome)).andExpect(status().isConflict());
        outcome.put("status","failed");
        mvc.perform(signed(OUTPUT,outcome)).andExpect(status().isAccepted());
        mvc.perform(as(owner,get(REVIEWS+"/"+ref))).andExpect(status().isOk())
                .andExpect(jsonPath("$.outcome").value("partial"))
                .andExpect(jsonPath("$.prioritizedCount").value(1)).andExpect(jsonPath("$.detailCount").value(0))
                .andExpect(jsonPath("$.evidenceUpdates[0].focus").value(evidence));
        mvc.perform(as(owner,get(REVIEWS).param("productId",approval.get("productId").toString())))
                .andExpect(status().isOk()).andExpect(jsonPath("$.recent[0].outcome").value("partial"));
    }

    @Test
    void cancellationAfterInventoryDoesNotRunDetailOrChargeAgain() throws Exception {
        var receipt = beginEvidenceReview();
        privateWorker().poll();
        commands.execute(ReviewTool.STEER,steer(receipt));
        var cancel = args("stop");
        cancel.put("reason","owner stopped");
        commands.execute(ReviewTool.CANCEL,cancel);
        privateWorker().poll();
        assertThat(grants.lock(ref).jobState()).isEqualTo("cancelled");
        verify(provider,never()).review(anyList(),eq(true),anyString());
        assertThat(db.queryForObject("select reserved_micros from review_pilot_budget",Integer.class)).isEqualTo(50000);
    }

    @Test
    void acceptedBriefAndSteerSurviveReplayWithoutLeakingIntoReceiptsOrRetainedHistory() throws Exception {
        approveEvidenceReview(false);
        var opening = start();
        String brief = "  Compare the supplied signals.\nExplain priority.  ";
        opening.put("instruction",brief);
        var receipt = commands.execute(ReviewTool.START,opening);
        assertThat(commands.execute(ReviewTool.START,opening)).isEqualTo(receipt);
        assertThat(json(receipt)).doesNotContain(brief.strip().split("\n")[0]);
        var early = steer(receipt);
        early.put("commandId","early");
        early.put("instruction","Wrong turn");
        assertThat(commands.execute(ReviewTool.STEER,early)).containsEntry("status","rejected");
        assertThat(grants.managerTurn(grants.lock(ref),1).orElseThrow().instruction()).isEqualTo(brief);
        privateWorker().poll();
        var follow = steer(receipt);
        follow.put("instruction","Identify missing details.");
        var applied = commands.execute(ReviewTool.STEER,follow);
        assertThat(commands.execute(ReviewTool.STEER,follow)).isEqualTo(applied);
        early.put("commandId","stale");
        assertThat(commands.execute(ReviewTool.STEER,early)).containsEntry("status","stale");
        outbox.purge();
        privateWorker().poll();
        verify(provider).review(anyList(),eq(false),eq(brief));
        verify(provider).review(anyList(),eq(true),eq("Identify missing details."));
        assertThat(json(commands.execute(ReviewTool.STATUS,args("read"))))
                .doesNotContain("Compare the supplied", "Wrong turn", "Identify missing details");
        String stored = "select count(*) from review_commands where manager_instruction is not null";
        assertThat(db.queryForObject(stored,Integer.class)).isEqualTo(2);
        db.update("update review_grants set expires_at=? where grant_ref=?",System.currentTimeMillis()-1,ref);
        outbox.purge();
        assertThat(db.queryForObject(stored,Integer.class)).isZero();
        assertThat(count("review_commands")).isEqualTo(4);
    }

    @Test
    void invalidManagerBriefCannotStartOrSpendWorkerBudget() throws Exception {
        approveEvidenceReview(false);
        for (String bad : List.of("  ", "x".repeat(2049), "a\0b")) {
            var opening = start();
            opening.put("instruction",bad);
            assertThatThrownBy(() -> commands.execute(ReviewTool.START,opening)).hasMessageContaining("400");
        }
        assertThat(count("review_commands")).isZero();
        assertThat(db.queryForObject("select reserved_micros from review_pilot_budget",Integer.class)).isZero();
    }

    @Test
    void mismatchedReceiptCannotPromptForAnotherDecision() throws Exception {
        var receipt = new HashMap<>(beginEvidenceReview());
        receipt.put("commandId","different");
        db.update("update review_commands set receipt=? where grant_ref=?", json(receipt),ref);
        privateWorker().poll();
        assertThat(grants.lock(ref).jobState()).isEqualTo("failed");
        assertThat(db.queryForObject("select next_step from review_grants where grant_ref=?",Long.class,ref)).isNull();
        assertDecision(object(db.queryForObject("select payload from review_events where grant_ref=?",String.class,ref)),null);
        assertThat(count("review_pilot_calls")).isZero();
        verify(provider,never()).review(anyList(),anyBoolean(),anyString());
    }

    @Test
    void ownerEvidenceCannotBeSteeredBeforeTheInventory() throws Exception {
        var receipt = beginEvidenceReview();
        assertThat(commands.execute(ReviewTool.STEER,steer(receipt))).containsEntry("status","rejected");
        privateWorker().poll();
        assertDecision(object(db.queryForObject("select payload from review_events where grant_ref=?",String.class,ref)),"start");
        assertThat(grants.lock(ref).revision()).isOne();
    }

    @Test
    void signedEvidenceOrderCannotBeReplacedBySnapshotOrAnotherScope() throws Exception {
        approveEvidenceReview(true);
        var saved = grants.lock(ref);
        assertThat(saved.specialistReleaseId()).isEqualTo("rel-test");
        assertThat(saved.bindingRevision()).isEqualTo(1L);
        var approved = List.copyOf(grants.verify(saved).ids().keySet());
        for (var wrong : List.of(List.of(saved.snapshotRef()), approved.reversed(), List.of(approved.getFirst()))) {
            var command = start();
            command.put("evidenceScope", wrong);
            assertThatThrownBy(() -> commands.execute(ReviewTool.START, command)).hasMessageContaining("403");
        }
        assertThat(grants.lock(ref).jobId()).isNull();
        assertThat(db.queryForObject("select reserved_micros from review_pilot_budget", Integer.class)).isZero();
    }

    @Test
    void changedRecipientStopsReauthorizationSteeringReopenAndDelivery() throws Exception {
        var receipt = beginEvidenceReview();
        var saved = grants.lock(ref);
        assertThat(saved.specialistId()).isEqualTo("repository-review");
        mvc.perform(signed(AUTH, authorization())).andExpect(status().isOk())
                .andExpect(jsonPath("$.specialistId").value(saved.specialistId()))
                .andExpect(jsonPath("$.evidenceScope[0]").value(evidence));
        privateWorker().poll();
        assertThat(grants.lock(ref).watermark()).isOne();
        var scope = config.admissionScope(ReviewProperties.Mode.EVIDENCE);
        try {
            config.setSpecialistId("different-profile");
            var changed = authorization();
            changed.put("specialistId", "different-profile");
            mvc.perform(signed(AUTH, changed)).andExpect(status().isForbidden());
            assertThat(grants.availableMicros(ReviewProperties.Mode.EVIDENCE)).isZero();
            config.setSpecialistId(saved.specialistId());
            config.setBindingRevision(2);
            mvc.perform(signed(AUTH, authorization())).andExpect(status().isForbidden());
            config.setBindingRevision(1);
            config.setReleaseId("rel-new");
            assertThat(config.admissionScope(ReviewProperties.Mode.EVIDENCE)).isNotEqualTo(scope);
            mvc.perform(signed(AUTH, authorization())).andExpect(status().isForbidden());
            assertThatThrownBy(() -> commands.execute(ReviewTool.STEER, steer(receipt))).hasMessageContaining("403");
            mvc.perform(as(owner, post(REVIEWS + "/" + ref + "/recover"))).andExpect(status().isForbidden());
            outbox.deliverNext();
            verifyNoInteractions(delivery);
            assertThat(db.queryForObject("select delivery from review_events where grant_ref=?", String.class, ref))
                    .isEqualTo("blocked");
        } finally {
            config.setSpecialistId("repository-review");
            config.setBindingRevision(1);
            config.setReleaseId("rel-test");
        }
    }

    @Test
    void storedEvidenceScopeAndConsentWindowCannotExpandOnResume() throws Exception {
        beginEvidenceReview();
        var saved = grants.lock(ref);
        db.update("update review_grants set scope_refs=? where grant_ref=?", json(List.of(evidence, "extra")), ref);
        mvc.perform(signed(AUTH, authorization())).andExpect(status().isForbidden());
        db.update("update review_grants set scope_refs=?, expires_at=? where grant_ref=?",
                saved.scopeRefs(), saved.expiresAt() + 1, ref);
        mvc.perform(signed(AUTH, authorization())).andExpect(status().isForbidden());
        db.update("update review_grants set expires_at=?, specialist_id=null where grant_ref=?", saved.expiresAt(), ref);
        mvc.perform(signed(AUTH, authorization())).andExpect(status().isForbidden());
        privateWorker().poll();
        verify(provider, never()).review(anyList(), anyBoolean(), anyString());
        assertThat(grants.lock(ref).jobState()).isEqualTo("failed");
    }

    @Test
    void ownerEvidenceUsesRealScopedRowsWithNoFixtureIdsOrSourceConsent() throws Exception {
        var receipt = beginEvidenceReview();
        var stale = steer(receipt);
        stale.put("expectedJobRevision", 8);
        stale.put("commandId", "old-inventory-steer");
        assertThat(commands.execute(ReviewTool.STEER, stale)).containsEntry("status", "stale");
        assertThat(commands.execute(ReviewTool.START, start())).isEqualTo(receipt);
        privateWorker().poll();
        var initial = commands.execute(ReviewTool.STATUS, args("before-steer"));
        var inventory = ((List<?>) initial.get("events")).getFirst();
        assertDecision(inventory, "start");
        var applied = commands.execute(ReviewTool.STEER,steer(receipt));
        assertThat(commands.execute(ReviewTool.STEER,steer(receipt))).isEqualTo(applied);
        privateWorker().poll();
        assertThat(grants.lock(ref).jobState()).isEqualTo("completed");
        assertThat(db.queryForObject("select next_step from review_grants where grant_ref=?",Long.class,ref)).isNull();
        privateWorker().poll();
        var replay = (List<?>) commands.execute(ReviewTool.STATUS, args("after-steer")).get("events");
        assertThat(replay).hasSize(3);
        assertThat(replay.getFirst()).isEqualTo(inventory);
        assertDecision(replay.get(1), null);
        assertDecision(replay.getLast(), null);
        mvc.perform(as(owner,get(REVIEWS+"/"+ref))).andExpect(status().isOk())
                .andExpect(jsonPath("$.evidenceUpdates.length()").value(2))
                .andExpect(jsonPath("$.evidenceUpdates[0].focus").value(evidence));
        assertThat(json(commands.execute(ReviewTool.STATUS,args("read"))))
                .contains("status=OPEN","redaction=NONE").doesNotContain("private","redaction=REDACTED");
        db.update("update normalized_findings set status='RESOLVED' where scan_run_id=?",approval.get("scanId"));
        mvc.perform(as(owner,get(REVIEWS+"/"+ref))).andExpect(status().isForbidden());
        config.setSourceScanId(UUID.randomUUID());
        assertThat(config.pilotConfigured()).isFalse();
    }

    private static void assertDecision(Object event, String command) {
        var data = object(json(((Map<?,?>)event).get("data")));
        if (command == null) assertThat(data).doesNotContainKeys("decisionRequired", "respondingToCommandId");
        else assertThat(data).containsEntry("decisionRequired", true).containsEntry("respondingToCommandId", command);
    }

    @Test
    void sameBindingSeparatesDirectExportAndEvidenceAndReservesAllSourceTurns(@org.junit.jupiter.api.io.TempDir Path dir)
            throws Exception {
        config.setPilotId("combined");
        config.setOwnerEvidenceEnabled(true);
        db.update("insert into review_pilot_budget(singleton,pilot_id,binding_id,ceiling_micros,reserved_micros) values(1,'combined','pilot',375000,25000)");
        when(provider.ready()).thenReturn(true);
        privateWorker().poll();
        var doc = json(Map.of("provider","GITHUB","repository","owner/app","revision","a".repeat(40),
                "files",List.of(Map.of("path","app.ts","digest",hash("code")))));
        Files.writeString(dir.resolve("manifest.json"),doc);
        config.setSourceRoot(dir);
        config.setSourceOwnerId(owner.getId());
        UUID product = (UUID)approval.get("productId");
        config.setSourceProductId(product);
        config.setCodexSnapshot(hash(doc));
        var file = config.source().files().getFirst().id();
        db.update("update review_pilot_budget set source_scope_hash=?,source_last_seen=?",
                config.admissionScope(ReviewProperties.Mode.SOURCE),System.currentTimeMillis());
        mvc.perform(as(owner,get(REVIEWS).param("productId",product.toString())))
                .andExpect(status().isOk()).andExpect(jsonPath("$.sourceAvailable").value(true))
                .andExpect(jsonPath("$.evidenceAvailable").value(true)).andExpect(jsonPath("$.choices.length()").value(1));
        var req = selection();
        req.remove("scanId");
        req.put("approvedSourceRevision","a".repeat(40));
        req.put("approvedCodexSnapshot",hash(doc));
        mvc.perform(as(owner,post(REVIEWS)).contentType("application/json").content(json(req))).andExpect(status().isForbidden());
        req.put("evidenceIds",List.of(file));
        req.put("approveOwnerEvidence",true);
        mvc.perform(as(owner,post(REVIEWS)).contentType("application/json").content(json(req))).andExpect(status().isForbidden());
        req.remove("approveOwnerEvidence");
        when(runtime.start(any())).thenAnswer(call -> {
            ReviewGrants.Grant saved = call.getArgument(0);
            ref = saved.grantRef();
            grant = Map.of("snapshotRef",saved.snapshotRef());
            evidence = grants.verify(saved).ids().keySet().iterator().next();
            return Map.of("runId",saved.source()?"run":"run2","status","RUNNING","revision",1);
        });
        assertThat(startReview(req)).containsKey("source").doesNotContainKey("evidenceUpdates");
        assertThat(grants.lock(ref).scanId()).isNull();
        String codeRef = ref;
        var receipt = commands.execute(ReviewTool.START,start());
        assertThat(commands.execute(ReviewTool.START,start())).isEqualTo(receipt);
        assertThat(grants.available(ReviewProperties.Mode.SOURCE)).isFalse();
        assertThat(db.queryForObject("select reserved_micros from review_pilot_budget",Integer.class)).isEqualTo(325000);
        var deniedTopic = steer(receipt);
        deniedTopic.put("instruction","TESTING");
        assertThatThrownBy(() -> commands.execute(ReviewTool.STEER,deniedTopic)).hasMessageContaining("400");
        var info = selection();
        info.put("approveOwnerEvidence",true);
        var priority = startReview(info);
        assertThat(priority).containsKey("evidenceUpdates").doesNotContainKeys("source","codexSnapshot");
        var cmd = start();
        cmd.put("runId","run2");
        cmd.put("delegationId","delegation2");
        cmd.put("instruction","PERFORMANCE");
        commands.execute(ReviewTool.START,cmd);
        // Exercise each role with only the properties deployed to that worker.
        config.setOwnerEvidenceEnabled(false);
        assertThatThrownBy(() -> grants.verify(grants.lock(ref))).hasMessageContaining("403");
        var codeWorker = privateWorker();
        var cli = mock(CodexReadiness.class);
        when(cli.ready()).thenReturn(true);
        org.springframework.test.util.ReflectionTestUtils.setField(codeWorker,"codex",cli);
        db.update("update review_grants set watermark=1,next_step=0 where grant_ref=?",codeRef);
        codeWorker.poll();
        assertThat(grants.lock(codeRef).jobState()).isEqualTo("failed");
        assertThat(grants.lock(ref).watermark()).isZero();
        config.setSourceOwnerId(null);
        config.setSourceProductId(null);
        config.setCodexSnapshot(null);
        config.setOwnerEvidenceEnabled(true);
        assertThatThrownBy(() -> grants.verify(grants.lock(codeRef))).hasMessageContaining("403");
        when(provider.review(anyList(),anyBoolean(),eq("PERFORMANCE"))).thenReturn(Optional.of(decision));
        privateWorker().poll();
        assertThat(grants.lock(ref).watermark()).isOne();
        assertThat(db.queryForObject("select reserved_micros from review_pilot_budget",Integer.class)).isEqualTo(375000);
        verify(provider,never()).requestOnce(any(),anyInt());
    }

    private void preparePilot(int ceiling) throws Exception {
        config.setPilotId("isolated");
        config.setSyntheticScanId((UUID) approval.get("scanId"));
        config.setSyntheticEvidenceIds(List.of((UUID) ((List<?>) approval.get("evidenceIds")).getFirst()));
        db.update("insert into review_pilot_budget(singleton,pilot_id,binding_id,ceiling_micros) values(1,?,?,?)",
                "isolated", "pilot", ceiling);
        when(provider.ready()).thenReturn(true);
        privateWorker().poll();
        assertThat(grants.available()).isTrue();
        mvc.perform(as(owner, get(REVIEWS).param("productId", approval.get("productId").toString())))
                .andExpect(status().isOk()).andExpect(jsonPath("$.choices").isEmpty())
                .andExpect(jsonPath("$.syntheticReview").value(true));
        var request = selection();
        request.put("approveSyntheticReview", true);
        if (config.getCodexSnapshot() != null) request.put("approvedCodexSnapshot", config.getCodexSnapshot());
        mvc.perform(as(owner, post(REVIEWS)).contentType("application/json").content(json(request)))
                .andExpect(status().isForbidden());
        db.update("update scanner_evidence_items set redaction_status='REDACTED' where id=?",
                config.getSyntheticEvidenceIds().getFirst());
        mvc.perform(as(owner, post(REVIEWS)).contentType("application/json").content(json(selection())))
                .andExpect(status().isForbidden());
        mvc.perform(as(owner, post(OWNER)).contentType("application/json").content(json(approval)))
                .andExpect(status().isForbidden());
        assertThatThrownBy(() -> commands.execute(ReviewTool.START, start())).hasMessageContaining("403");
        when(runtime.start(any())).thenAnswer(call -> {
            ReviewGrants.Grant saved = call.getArgument(0);
            ref = saved.grantRef();
            grant = Map.of("snapshotRef", saved.snapshotRef());
            evidence = "e-" + hash(ref + ":" + config.getSyntheticEvidenceIds().getFirst()).substring(0,32);
            return Map.of("runId","run","status","RUNNING","revision",1);
        });
        startReview(request);
        commands.execute(ReviewTool.START, start());
    }

    @Test
    void optInRequiresApprovedRedactedFixtureAndProducesBoundedSteeredObservations() throws Exception {
        preparePilot(50_000);
        when(provider.review(anyList(),anyBoolean())).thenAnswer(call -> {
            assertThat(org.springframework.transaction.support.TransactionSynchronizationManager
                    .isActualTransactionActive()).isFalse();
            assertThat(db.queryForObject("select reserved_micros from review_pilot_budget", Integer.class))
                    .isPositive();
            assertThat(json(call.getArgument(0))).doesNotContain("private", "opaque", evidence, ref);
            return Optional.of(decision);
        });
        worker.executeNext();
        assertThat(count("review_events")).isZero();
        privateWorker().poll();
        var receipt = commands.execute(ReviewTool.START, start());
        var steering = steer(receipt);
        var applied = commands.execute(ReviewTool.STEER, steering);
        assertThat(applied).containsEntry("status","applied");
        assertThat(commands.execute(ReviewTool.STEER,steering)).isEqualTo(applied);
        privateWorker().poll();
        db.update("update review_grants set next_step=0 where grant_ref=?", ref);
        privateWorker().poll();
        var status = commands.execute(ReviewTool.STATUS, args("read"));
        assertThat(status).containsEntry("eventWatermark",3).containsEntry("jobState","completed");
        assertThat(json(status)).contains("AI priority:", "severity=HIGH", "confirm which workflow")
                .doesNotContain("private", "opaque", "input_tokens", "decisionRequired", "respondingToCommandId");
        verify(provider).review(anyList(),eq(false));
        verify(provider).review(anyList(),eq(true));
        assertThat(grants.available()).isFalse();
        assertThat(db.queryForObject("select sum(input_tokens) from review_pilot_calls", Integer.class)).isEqualTo(180);
    }

    @Test
    void oneBudgetAcrossStepsAndRestartsWithNoSilentProjection() throws Exception {
        preparePilot(25_000);
        when(provider.review(anyList(),anyBoolean())).thenReturn(Optional.of(decision));
        privateWorker().poll();
        commands.execute(ReviewTool.STEER, steer(commands.execute(ReviewTool.START, start())));
        privateWorker().poll();
        var status = commands.execute(ReviewTool.STATUS,args("read"));
        assertThat(status).containsEntry("jobState","failed");
        assertThat(json(status)).contains("budget has been reached");
        verify(provider,times(1)).review(anyList(),anyBoolean());
        db.update("delete from review_grants");
        assertThat(count("review_pilot_calls")).isOne();
        assertThat(grants.available()).isFalse();
    }

    @Test
    void aLostWorkerResponseIsChargedOnceAndNeverReissued() throws Exception {
        preparePilot(50_000);
        when(provider.review(anyList(),anyBoolean())).thenThrow(new IllegalStateException("simulated crash"));
        assertThatThrownBy(() -> privateWorker().poll()).isInstanceOf(IllegalStateException.class);
        db.update("update review_pilot_calls set reserved_at=0");
        db.update("update review_grants set next_step=0 where grant_ref=?", ref);
        privateWorker().poll();
        assertThat(commands.execute(ReviewTool.STATUS,args("read"))).containsEntry("jobState","failed");
        verify(provider,times(1)).review(anyList(),anyBoolean());
        assertThat(db.queryForObject("select reserved_micros from review_pilot_budget",Integer.class)).isEqualTo(25_000);
    }

    @Test
    void cancellationDuringInferenceDiscardsLateResponse() throws Exception {
        preparePilot(25_000);
        when(provider.review(anyList(),anyBoolean())).thenAnswer(call -> {
            var cancel = args("cancel");
            cancel.put("reason", "stop");
            commands.execute(ReviewTool.CANCEL,cancel);
            return Optional.of(decision);
        });
        privateWorker().poll();
        assertThat(commands.execute(ReviewTool.STATUS,args("read"))).containsEntry("jobState","cancelled")
                .containsEntry("eventWatermark",1);
        assertThat(db.queryForObject("select state from review_pilot_calls", String.class)).isEqualTo("discarded");
        assertThat(db.queryForObject("select payload from review_events", String.class)).doesNotContain("AI priority:");
    }

    @Test
    void scopeChangeAndProviderFailureCannotProduceAnObservation() throws Exception {
        preparePilot(25_000);
        config.setSyntheticEvidenceIds(List.of(UUID.randomUUID()));
        privateWorker().poll();
        assertThat(grants.available()).isFalse();
        verify(provider,never()).review(anyList(),anyBoolean());
        config.setSyntheticEvidenceIds(List.of((UUID) ((List<?>) approval.get("evidenceIds")).getFirst()));
        when(provider.review(anyList(),anyBoolean())).thenReturn(Optional.empty());
        privateWorker().poll();
        var status = commands.execute(ReviewTool.STATUS,args("read"));
        assertThat(status).containsEntry("jobState","failed");
        assertThat(json(status)).contains("AI evidence review failed").doesNotContain("AI priority:");
    }

    @Test
    @org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable(named="PRODUS_TEST_CODEX_BIN",matches=".+")
    void installedCliResumesSameApprovedJobAcrossRestarts(@org.junit.jupiter.api.io.TempDir Path root) throws Exception {
        var input = Files.createDirectory(root.resolve("input"));
        var homes = Files.createDirectory(root.resolve("homes"));
        Files.writeString(input.resolve("README.md"), "A synthetic booking app.");
        Files.writeString(input.resolve("RELEASE.md"), "Publish the approved build.");
        Files.writeString(input.resolve("ROLLBACK.md"), "Return to the previous release.");
        Files.writeString(input.resolve("not-approved.txt"), "must-not-appear");
        config.setCodexSnapshot(hash(json(CodexReadiness.documents(input))));
        when(provider.ready()).thenReturn(true);
        var deliveries = new java.util.ArrayList<String>();
        when(provider.requestOnce(any())).thenAnswer(invocation -> {
            byte[] bytes = invocation.getArgument(0);
            deliveries.add(new String(bytes, UTF_8));
            String choice = switch (deliveries.size()) {
                case 1 -> "RELEASE_STEPS";
                case 2 -> "SUCCESS_CRITERIA";
                default -> "COVERED";
            };
            var message = Map.of("role","assistant","type","message","status","completed",
                    "content",List.of(Map.of("type","output_text","text",json(Map.of("finding",choice,"line",1)))));
            return Optional.of(json(Map.of("status","completed","model","gpt-5.4-mini","output",List.of(message),
                    "usage",Map.of("input_tokens",310,"output_tokens",20))).getBytes(UTF_8));
        });
        // Synthetic fixture provisioning uses the same heartbeat row as a separately deployed process.
        db.update("insert into review_pilot_budget(singleton,pilot_id,binding_id,ceiling_micros) values(1,'cli','pilot',160000)");
        config.setPilotId("cli");
        config.setSyntheticScanId((UUID) approval.get("scanId"));
        UUID item = (UUID) ((List<?>) approval.get("evidenceIds")).getFirst();
        config.setSyntheticEvidenceIds(List.of(item));
        db.update("update scanner_evidence_items set redaction_status='REDACTED' where id=?", item);
        var poll = (Runnable) () -> {
            var instance = privateWorker();
            var client = new CodexSession(Path.of(System.getenv("PRODUS_TEST_CODEX_BIN")),homes);
            var reviewer = new CodexReadiness(config.getCodexSnapshot(),input,client,provider);
            org.springframework.test.util.ReflectionTestUtils.setField(instance,"codex",reviewer);
            instance.poll();
        };
        poll.run();
        var request = selection();
        request.put("approveSyntheticReview",true);
        mvc.perform(as(owner,post(REVIEWS)).contentType("application/json").content(json(request)))
                .andExpect(status().isForbidden());
        request.put("approvedCodexSnapshot",config.getCodexSnapshot());
        when(runtime.start(any())).thenAnswer(call -> {
            ReviewGrants.Grant saved = call.getArgument(0);
            ref = saved.grantRef();
            grant = Map.of("snapshotRef", saved.snapshotRef());
            evidence = "e-" + hash(ref + ":" + item).substring(0,32);
            return Map.of("runId","run","status","RUNNING","revision",1);
        });
        when(runtime.status("run")).thenReturn(Map.of("runId","run","status","RUNNING","revision",1));
        startReview(request);
        var receipt = commands.execute(ReviewTool.START,start());
        poll.run();
        assertThat(deliveries).hasSize(1);
        var thread = db.queryForObject("select cli_thread from review_grants where grant_ref=?",UUID.class,ref);
        assertThat(thread).isNotNull();
        int revision = 1;
        for (String phase : List.of("RELEASE","ROLLBACK")) {
            var args = steer(receipt);
            args.put("commandId",phase);
            args.put("instruction",phase);
            args.put("expectedJobRevision",revision);
            assertThat(commands.execute(ReviewTool.STEER,args)).containsEntry("status","applied");
            revision++;
            poll.run();
            assertThat(deliveries).hasSize(revision);
            assertThat(db.queryForObject("select cli_thread from review_grants where grant_ref=?",UUID.class,ref))
                    .isEqualTo(thread);
            args.put("commandId",phase+"-repeat");
            args.put("expectedJobRevision",revision);
            assertThat(commands.execute(ReviewTool.STEER,args)).containsEntry("status","already_applied");
            mvc.perform(as(owner,get(REVIEWS+"/"+ref))).andExpect(status().isOk())
                    .andExpect(jsonPath("$.readinessUpdates.length()").value(revision));
        }
        assertThat(deliveries.getLast()).contains("synthetic booking", "Publish the approved",
                "Return to the previous", "Describe how to tell").doesNotContain(
                "must-not-appear","private","opaque",thread.toString(), "tools",root.toString());
        assertThat(db.queryForObject("select reserved_micros from review_pilot_budget",Integer.class)).isEqualTo(120000);
        db.update("update review_grants set next_step=0 where grant_ref=?",ref);
        poll.run();
        assertThat(commands.execute(ReviewTool.STATUS,args("read"))).containsEntry("jobState","completed")
                .containsEntry("eventWatermark",4);
        verify(provider,never()).review(anyList(),anyBoolean());
        try (var dirs = Files.list(homes)) { assertThat(dirs.count()).isOne(); }
    }

    @org.junit.jupiter.params.ParameterizedTest
    @org.junit.jupiter.params.provider.ValueSource(booleans={false,true})
    @org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable(named="PRODUS_TEST_CODEX_BIN",matches=".+")
    void sourceReviewUsesOneRealThreadAndDeliversBeforeCompletion(boolean reverse, @org.junit.jupiter.api.io.TempDir Path root) throws Exception {
        var topics = reverse ? List.of("RELIABILITY","PERFORMANCE") : List.of("PERFORMANCE","RELIABILITY");
        var homes = Files.createDirectory(root.resolve("homes"));
        var files = new ArrayList<Map<String,String>>();
        for (var name : List.of("NotificationService.java","PlatformNotificationRepository.java","NotificationDeliveryScheduler.java")) {
            String path = "src/main/java/com/produs/notifications/" + name;
            byte[] bytes = Files.readAllBytes(Path.of(path));
            Files.write(root.resolve(hash(bytes)), bytes);
            files.add(Map.of("path",path,"digest",hash(bytes)));
        }
        String commit = "b".repeat(40);
        var manifest = json(Map.of("provider","GITHUB","repository","test/ProdUS","revision",commit,"files",files));
        Files.writeString(root.resolve("manifest.json"),manifest);
        config.setSourceRoot(root);
        config.setSourceScanId((UUID)approval.get("scanId"));
        config.setSourceOwnerId(owner.getId());
        config.setSourceProductId((UUID)approval.get("productId"));
        config.setCodexSnapshot(hash(manifest));
        config.setPilotId("source");
        db.update("insert into review_pilot_budget(singleton,pilot_id,binding_id,ceiling_micros) values(1,'source','pilot',300000)");
        when(provider.ready()).thenReturn(true);
        var deliveries = new ArrayList<String>();
        when(provider.requestOnce(any(),eq(55))).thenAnswer(call -> {
            deliveries.add(new String((byte[])call.getArgument(0),UTF_8));
            var issue = ReviewSourceTest.issue();
            if (deliveries.size()==2) issue.put("title","Bound the notification query");
            var result = json(Map.of("findings",deliveries.size()==3 ? List.of() : List.of(issue)));
            var message = Map.of("role","assistant","type","message","status","completed",
                    "content",List.of(Map.of("type","output_text","text",result)));
            return Optional.of(json(Map.of("status","completed","model",CodexReadiness.MODEL,"output",List.of(message),
                    "usage",Map.of("input_tokens",2300,"output_tokens",160))).getBytes(UTF_8));
        });
        Runnable poll = () -> {
            var instance = privateWorker();
            var session = new CodexSession(Path.of(System.getenv("PRODUS_TEST_CODEX_BIN")),homes);
            org.springframework.test.util.ReflectionTestUtils.setField(instance,"codex",new CodexReadiness(config,session,provider));
            instance.poll();
        };
        poll.run();
        String product = approval.get("productId").toString();
        mvc.perform(as(owner,get(REVIEWS).param("productId",product))).andExpect(status().isForbidden());
        db.update("update scan_sources set provider_type='GITHUB',external_repository_full_name='test/ProdUS' where product_profile_id=?",
                approval.get("productId"));
        mvc.perform(as(owner,get(REVIEWS).param("productId",product))).andExpect(status().isOk())
                .andExpect(jsonPath("$.source.files.length()").value(3)).andExpect(jsonPath("$.choices").isEmpty());
        var request = selection();
        var ids = config.source().files().stream().limit(2).map(ReviewSource.Entry::id).toList();
        request.put("evidenceIds",ids);
        request.put("approvedCodexSnapshot",config.getCodexSnapshot());
        mvc.perform(as(owner,post(REVIEWS)).contentType("application/json").content(json(request)))
                .andExpect(status().isForbidden());
        request.put("approvedSourceRevision",commit);
        when(runtime.start(any())).thenAnswer(call -> {
            ReviewGrants.Grant saved = call.getArgument(0);
            ref = saved.grantRef();
            grant = Map.of("snapshotRef",saved.snapshotRef());
            return Map.of("runId","run","status","RUNNING","revision",1);
        });
        when(runtime.status("run")).thenReturn(Map.of("runId","run","status","RUNNING","revision",1));
        startReview(request);
        var scope = grants.verify(grants.lock(ref)).ids().keySet().stream().toList();
        evidence = scope.getFirst();
        assertThatThrownBy(() -> commands.execute(ReviewTool.START,start())).hasMessageContaining("403");
        var events = new ArrayList<Map<String,Object>>();
        when(delivery.post(any(),any())).thenAnswer(call -> {
            events.add(object((byte[])call.getArgument(1)));
            return new ReviewDelivery.Result(UUID.randomUUID().toString(),false,0);
        });
        try (var manager = new ReviewSourceTest.Manager(ref, grant.get("snapshotRef").toString(), scope)) {
            UUID thread = null;
            for (int i=0; i<3; i++) {
                var msg = manager.next(i, events);
                if (i > 0 && !manager.connected()) msg.put("instruction",
                        i == 1 ? topics.getFirst() : "Continue the approved review. " + "x".repeat(245));
                var receipt = sourceTool(i==0?"start":"steer",msg);
                assertThat(receipt).containsEntry("status",i==0?"accepted":"applied");
                assertThat(sourceTool(i==0?"start":"steer",msg)).isEqualTo(receipt);
                manager.receipt(receipt);
                if (i == 1 && !manager.connected()) {
                    var stale = new HashMap<>(msg);
                    stale.put("commandId","stale-retry");
                    assertThat(commands.execute(ReviewTool.STEER,stale)).containsEntry("status","stale");
                    stale.put("commandId","already-requested");
                    stale.put("expectedJobRevision",2);
                    assertThat(commands.execute(ReviewTool.STEER,stale)).containsEntry("status","already_applied");
                }
                poll.run();
                outbox.deliverNext();
                assertThat(events).hasSize(i+1);
                assertThat(events.getLast()).containsEntry("type","observation").containsEntry("sequence",i+1);
                assertDecision(events.getLast(), i < 2 ? (String)msg.get("commandId") : null);
                var metadata = object(((Map<?,?>)events.getLast().get("data")).get("text").toString());
                assertThat(metadata).containsEntry("lastReceipt",Map.of("status",i==0?"accepted":"applied","jobRevision",i+1))
                        .containsEntry("remainingTopics", i == 1 && !manager.connected()
                                ? topics.subList(1,2) : List.of("PERFORMANCE","RELIABILITY").subList(i,2));
                assertThat(deliveries).hasSize(i+1);
                var actual = db.queryForObject("select cli_thread from review_grants where grant_ref=?",UUID.class,ref);
                if (thread != null) assertThat(actual).isEqualTo(thread);
                thread = actual;
                assertThat(thread).isNotNull();
                mvc.perform(as(owner,get(REVIEWS+"/"+ref))).andExpect(status().isOk())
                        .andExpect(jsonPath("$.sourceUpdates.length()").value(i+1))
                        .andExpect(jsonPath("$.sourceUpdates[0].findings[0].path").value(files.getFirst().get("path")))
                        .andExpect(jsonPath("$.jobState").value("running"));
                if (i < 2 && !manager.connected()) mvc.perform(signed(OUTPUT,proposal(i+1,i==0?"provisional":"revised")))
                        .andExpect(status().isAccepted());
            }
            poll.run();
            outbox.deliverNext();
            assertThat(events.getLast()).containsEntry("type","completed");
            assertDecision(events.getLast(),null);
            var statusArgs = manager.next(3,events);
            var status = sourceTool("status",statusArgs);
            assertThat(status).containsEntry("eventWatermark",4).containsEntry("coverage",scope);
            int from = (Integer) statusArgs.get("fromSequence");
            assertThat(status.get("events")).isEqualTo(events.subList(from - 1, events.size()));
            var replay = new HashMap<>(statusArgs);
            replay.put("fromSequence",1);
            replay.put("commandId","check-replay");
            assertThat(sourceTool("status",replay).get("events")).isEqualTo(events);
            manager.receipt(status);
            if (manager.connected()) {
                var timeline = manager.timeline();
                for (var item : timeline)
                    mvc.perform(signed(OUTPUT,object(json(item)))).andExpect(status().isAccepted());
                mvc.perform(as(owner,get(REVIEWS+"/"+ref))).andExpect(status().isOk())
                        .andExpect(jsonPath("$.outcome").value("completed"))
                        .andExpect(jsonPath("$.sourceUpdates.length()").value(3))
                        .andExpect(jsonPath("$.timeline[?(@.revision==2)].summary").value("Apply query limit"));
            }
        }
        assertThat(deliveries.getLast()).contains("notifications.stream().limit(50)", "interface PlatformNotificationRepository",
                "Bound the notification query", "RELIABILITY").doesNotContain("NotificationDeliveryScheduler","private title",ref,
                        "decisionRequired", "respondingToCommandId", "remainingTopics", "lastReceipt");
        assertThat(json(events)).doesNotContain("notifications.stream()", "interface PlatformNotificationRepository");
        assertThat(db.queryForObject("select reserved_micros from review_pilot_budget",Integer.class)).isEqualTo(300000);
        db.update("update scan_sources set authorization_status='REVOKED' where product_profile_id=?",approval.get("productId"));
        mvc.perform(as(owner,get(REVIEWS+"/"+ref))).andExpect(status().isForbidden());
    }

    @Test
    @org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable(named="PRODUS_TEST_CODEX_BIN",matches=".+")
    void repositoryReviewsCloneAndIsolateThreeTurnThreads(@org.junit.jupiter.api.io.TempDir Path root) throws Exception {
        var homes = Files.createDirectory(root.resolve("homes"));
        var first = runRepository(RepositoryFixture.create(root,"orders"), homes);
        reset(provider, runtime, delivery);
        createSnapshot();
        var second = runRepository(RepositoryFixture.create(root,"invoices"), homes);
        assertThat(first).isNotEqualTo(second);
        try (var dirs = Files.list(homes)) { assertThat(dirs.count()).isZero(); }
    }

    @org.junit.jupiter.params.ParameterizedTest
    @org.junit.jupiter.params.provider.ValueSource(strings={"PERFORMANCE","RELIABILITY","RELIABILITY,PERFORMANCE","PERFORMANCE,RELIABILITY"})
    @org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable(named="PRODUS_TEST_CODEX_BIN",matches=".+")
    @org.junit.jupiter.api.condition.DisabledIfEnvironmentVariable(named="PRODUS_TEST_FRAMEWORK_CP",matches=".+")
    void orderedReviewsStopAtTheApprovedTurn(String selection, @org.junit.jupiter.api.io.TempDir Path root) throws Exception {
        var homes = Files.createDirectory(root.resolve("homes"));
        var areas = List.of(selection.split(","));
        runRepository(RepositoryFixture.create(root,"orders"), homes, areas);
        assertThat(db.queryForObject("select reserved_micros from review_pilot_budget",Integer.class))
                .isEqualTo((areas.size() + 1) * SourceReadiness.RESERVATION);
        try (var dirs = Files.list(homes)) { assertThat(dirs.count()).isZero(); }
    }

    private UUID runRepository(RepositoryFixture repo, Path homes) throws Exception {
        return runRepository(repo, homes, null);
    }

    private UUID runRepository(RepositoryFixture repo, Path homes, List<String> areas) throws Exception {
        return runRepository(repo, homes, areas, false);
    }

    @org.junit.jupiter.params.ParameterizedTest
    @org.junit.jupiter.params.provider.ValueSource(strings={"PERFORMANCE","PERFORMANCE,RELIABILITY","RELIABILITY,PERFORMANCE",
            "RESOURCE_COST,SQL_QUERIES,INTEGRATIONS",
            "LIVE_FUNCTIONS,FEATURE_GAPS,API_CONTRACTS,CRITICAL_FLOW,DATA_INTEGRITY",
            "BUSINESS_RULES,TEST_GAPS,AI_CODE_CLEANUP,ERROR_RECOVERY,OBSERVABILITY",
            "ENV_CONFIG,INTEGRATIONS,AI_QUALITY,PAYMENTS,RESOURCE_COST",
            "SQL_QUERIES,REQUEST_LATENCY,CODE_SIZE,FRONTEND_WEIGHT,DELIVERY_PIPELINE"})
    @org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable(named="PRODUS_TEST_CODEX_BIN",matches=".+")
    @org.junit.jupiter.api.condition.DisabledIfEnvironmentVariable(named="PRODUS_TEST_FRAMEWORK_CP",matches=".+")
    void connectedOwnerSeesOnlyDeliveredMethods(String selection, @org.junit.jupiter.api.io.TempDir Path root) throws Exception {
        var areas = Arrays.stream(selection.split(",")).map(StudioLibrary::area).toList();
        config.setConnectedRepositories(true);
        config.setSkillStudioEnabled(true);
        var homes = Files.createDirectory(root.resolve("homes"));
        runRepository(RepositoryFixture.create(root,"orders"),homes,areas,true);
        assertThat(db.queryForObject("select count(*) from review_allowance_starts where owner_id=?",
                Integer.class,owner.getId())).isOne();
        assertThat(db.queryForObject("select reserved_micros from review_pilot_budget",Integer.class))
                .isEqualTo((areas.size() + 1) * SourceReadiness.RESERVATION);
        try (var dirs = Files.list(homes)) { assertThat(dirs.count()).isZero(); }
    }

    private ReviewRepository connectFixture(UUID product, String name, String revision,
                                             MockHttpServletRequestBuilder connect) throws Exception {
        when(github.resolve(any())).thenReturn(new ConnectedGitHub.Head(name,"main",revision));
        var response=mvc.perform(connect.contentType("application/json")
                .content(json(Map.of("productId",product,"url","https://github.com/"+name,
                        "branch","main","authorized",true))))
                .andExpect(status().is2xxSuccessful()).andReturn().getResponse().getContentAsByteArray();
        var source=UUID.fromString((String)object(response).get("id"));
        allowOneReview(owner.getId());
        return ConnectedRepositories.require(db,owner.getId(),product,source);
    }

    private void allowOneReview(UUID ownerId) {
        var now=java.time.LocalDate.now(java.time.ZoneOffset.UTC).withDayOfMonth(1);
        db.update("""
                insert into review_allowances(owner_id,month_start,valid_from_utc,expires_at_utc,
                    monthly_starts,daily_starts,monthly_worker_micros,daily_worker_micros,approval_ref)
                values(?,?,?,?,1,1,300000,300000,'method-fixture')
                """,ownerId,now,now.atStartOfDay(),now.plusMonths(1).atStartOfDay());
    }

    private static final String ORIGIN = "https://owner.invalid";
    private static final String CHAT = "/api/engage";
    private jakarta.servlet.http.Cookie cookie;
    private String csrf;
    private String room;
    private final String question = "Please review this booking.  ";

    private MockHttpServletRequestBuilder chat(String path, Object body) {
        return (body == null ? get(path).header("Sec-Fetch-Site","same-origin") :
                post(path).contentType("application/json").content(json(body)).header("Origin",ORIGIN))
                .cookie(cookie).header("X-CSRF-Token",csrf);
    }

    private Map<String,Object> ok(MockHttpServletRequestBuilder request) throws Exception {
        return object(mvc.perform(request).andExpect(status().is2xxSuccessful()).andReturn().getResponse().getContentAsByteArray());
    }

    private void openChat() throws Exception {
        openChat(null,null);
    }

    private void openChat(Path privateGrants, Long approvedId) throws Exception {
        int available=config.isAdaptiveFollowUps()?900000:700000;
        var source = engineeringSource(available,available);
        engage.setOwnerId(owner.getId());
        engage.setProductId((UUID)approval.get("productId"));
        engage.setPrivateRepositoryId(approvedId);
        if (privateGrants != null) {
            var product = engage.getProductId();
            var selected = repositories.insert(owner.getId(),product,
                    new ConnectedGitHub.Head("team/private","main",source.revision()),System.currentTimeMillis(),27L);
            source = repositories.require(owner.getId(),product,selected.id());
            config.setGithubGrantDirectory(privateGrants);
            config.setGithubCredentialsFile(privateGrants.resolve("unused"));
            db.update("insert into review_github_links values(?,?,?,1,'test','unused')",
                    owner.getId(),product,UUID.randomUUID());
            doReturn(true).when(links).enabled();
            doAnswer(call -> {
                assertThat(org.springframework.transaction.support.TransactionSynchronizationManager.isActualTransactionActive()).isFalse();
                ReviewRepository pin = call.getArgument(2);
                assertThat(pin.privateRepositoryId()).isEqualTo(27L);
                config.githubAccess(owner.getId(),product).publish(pin.name(), new ReviewGitHubClient.Grant(
                        "ghs_"+"x".repeat(30),27L,Instant.now().plusSeconds(3000)));
                return null;
            }).when(links).preparePrivate(eq(owner.getId()),eq(product),eq(source),any(UUID.class));
        }
        engage.setSourceId(source.sourceId());
        engage.setRevision(source.revision());
        loginChat();
    }

    private void loginChat() throws Exception {
        cookie = mvc.perform(as(owner,post(CHAT+"/session")).contentType("application/json").content("{}")
                .requestAttr("verifiedLogin",UUID.randomUUID().toString())
                .requestAttr("verifiedExpiry",new Date(System.currentTimeMillis()+1200000)).header("Origin",ORIGIN))
                .andExpect(status().isOk()).andReturn().getResponse().getCookie(EngageSessions.COOKIE);
        assertThat(cookie).isNotNull();
        csrf = "unused";
        var manifest = ok(chat(CHAT+"/bootstrap",Map.of()));
        assertThat(manifest).containsEntry("schemaVersion","loomai-workspace-private-adapter-v1");
        csrf = ((Map<?,?>)manifest.get("defaultHeaders")).get("X-CSRF-Token").toString();
        room = CHAT+"/conversations/"+ok(chat(CHAT+"/conversations", Map.of())).get("conversationId");
        when(runtime.objective(any(ReviewGrants.Grant.class))).thenReturn("Private test brief");
        when(runtime.exchange(anyString(),nullable(String.class),nullable(Map.class),anyString(),anyInt()))
                .thenAnswer(call -> {
                    String type = call.<String>getArgument(0).endsWith("messages") ? "WORK_ACCEPTED" : "WORK_STATUS";
                    return Map.of("type",type,"conversationId",room.substring(room.lastIndexOf('/')+1),
                            "success",true,"workId","parent","goal",Map.of("state","ACTIVE","answer","not reviewed"));
                });
    }

    @Test
    void historyReopensFromBrainAfterLogoutWithoutRestoringExecutionOrLeakingMetadata() throws Exception {
        openChat();
        assertThat(history.available(owner,engage.getProductId())).isFalse();
        assertThat(ok(chat(CHAT+"/history",null))).containsEntry("turns",List.of());
        String id = room.substring(room.lastIndexOf('/')+1);
        ok(chat(room+"/messages",Map.of("query",question)).header("Idempotency-Key","original"));
        var goal = Map.of("state","COMPLETE","terminal",true,"reviewedByManager",true,"answer","Checked.");
        doReturn(Map.of("success",true,"type","WORK_STATUS","workId","parent","goal",goal,"conversationId",id))
                .when(runtime).exchange(endsWith("/work/parent"),isNull(),isNull(),anyString(),eq(200));
        ok(chat(room+"/work/parent",null));
        assertThat(db.queryForObject("select answer_hash from engage_history where conversation_id=?",String.class,id))
                .isEqualTo(hash("Checked."));
        // A pre-upgrade conversation has only its original receipt.
        db.update("delete from engage_history where conversation_id=?",id);
        mvc.perform(chat(CHAT+"/logout",Map.of())).andExpect(status().isOk());
        mvc.perform(chat(CHAT+"/history",null)).andExpect(status().isForbidden());
        loginChat();
        assertThat(room).doesNotEndWith(id);
        assertThat(db.queryForObject("select count(*) from engage_requests where conversation_id=?",Integer.class,id)).isZero();
        String path = "/api/chat/me/conversations/"+id;
        var messages = List.of(
                Map.of("sequence",1,"role","USER","clientMessageId","original","content",question,"createdAt","2026-01-02T01:02:03Z"),
                Map.of("sequence",2,"role","AI","clientMessageId","goal-final:parent","content","Checked.",
                        "createdAt","2026-01-02T01:02:04Z","metadata","hidden"),
                Map.of("sequence",3,"role","AI","clientMessageId","other","content","not reviewed"));
        doAnswer(call -> {
            var token = call.<String>getArgument(3);
            var claims = object(Base64.getUrlDecoder().decode(token.split("[.]")[1]));
            assertThat(claims).containsEntry("sessionId",id).containsEntry("sub",owner.getId().toString())
                    .containsEntry("scopes",List.of("chat:conversations"));
            return Map.of("id",id,"participantMessages",messages,"authContext","hidden");
        }).when(runtime).exchange(eq(path),isNull(),isNull(),anyString(),eq(200));
        var saved = ok(chat(CHAT+"/history",null));
        assertThat(history.available(owner,engage.getProductId())).isTrue();
        assertThat(history.available(owner,UUID.randomUUID())).isFalse();
        assertThat(history.available(null,engage.getProductId())).isFalse();
        assertThat(json(saved)).contains(question,"Checked.").doesNotContain("hidden","not reviewed",id,"parent");
        assertThat(ok(chat(CHAT+"/history",null))).isEqualTo(saved);
        verify(runtime,times(1)).exchange(endsWith("/messages"),anyString(),anyMap(),anyString(),eq(202));
        doReturn(Map.of("id","different","participantMessages",messages)).when(runtime)
                .exchange(eq(path),isNull(),isNull(),anyString(),eq(200));
        mvc.perform(chat(CHAT+"/history",null)).andExpect(status().isBadGateway());
        doReturn(Map.of("id",id,"participantMessages",messages)).when(runtime)
                .exchange(eq(path),isNull(),isNull(),anyString(),eq(200));
        db.update("update engage_history set answer_hash=? where conversation_id=?",hash("wrong"),id);
        mvc.perform(chat(CHAT+"/history",null)).andExpect(status().isBadGateway());
        db.update("update engage_history set brain_hash=? where conversation_id=?",hash("different"),id);
        assertThat(history.available(owner,engage.getProductId())).isFalse();
        assertThat(ok(chat(CHAT+"/history",null))).containsEntry("turns",List.of());
        mvc.perform(chat(CHAT+"/history",null).queryParam("conversationId",id)).andExpect(status().isForbidden());
    }

    private String approveChat() throws Exception {
        int priorStarts = db.queryForObject("select count(*) from review_allowance_starts where owner_id=?",
                Integer.class, owner.getId());
        String path = room+"/specialist-approvals";
        var request = ok(chat(path,Map.of("query",question)));
        assertThat(request.get("reviewPath")).isEqualTo("/engage/review/"+room.substring(room.lastIndexOf('/')+1));
        String handle = request.get("approvalHandle").toString();
        var preview = ok(chat(path+"/review",null));
        assertThat(json(preview)).doesNotContain(handle,"reviewGrantRef","snapshotRef");
        var first = (Map<?,?>)((List<?>)preview.get("skills")).getFirst();
        var decision = Map.of("approve",true,"decisionId",preview.get("decisionId"),"repository",preview.get("repository"),
                "revision",preview.get("revision"),"specialist",preview.get("specialist"),
                "areas",List.of(first.get("area")),"digests",Map.of(first.get("area"),first.get("digest")),
                "reservationMicros",2*(int)preview.get("perTurn"),"retainFindings",true);
        var approved=new HashMap<String,Object>(decision);
        if (config.isAdaptiveFollowUps()) {
            approved.put("reservationMicros",3*(int)preview.get("perTurn"));
            approved.put("approvedDecisionProfile",((Map<?,?>)preview.get("decisionProfile")).get("pin"));
        }
        if (engage.getPrivateRepositoryId() != null) {
            assertThat(preview).containsEntry("privateRepository",true).doesNotContainKeys("privateBinding","privateRepositoryId");
            mvc.perform(chat(path+"/decision",approved)).andExpect(status().isBadRequest());
            approved.put("approvePrivateRepository",true);
        } else assertThat(preview).doesNotContainKey("privateRepository");
        if (config.isTrackOnlyChat()) {
            assertThat(preview).containsEntry("perTurn",0);
            mvc.perform(chat(path+"/decision",approved)).andExpect(status().isBadRequest());
            approved.put("trackingConsent",hash("stale"));
            mvc.perform(chat(path+"/decision",approved)).andExpect(status().isForbidden());
            approved.put("trackingConsent",preview.get("trackingConsent"));
        }
        ok(chat(path+"/decision",approved));
        assertThat(ok(chat(path+"/status",Map.of("approvalHandle",handle)))).containsEntry("state","APPROVED");
        assertThat(db.queryForObject("select count(*) from review_allowance_starts where owner_id=?",
                Integer.class,owner.getId())).isEqualTo(priorStarts);
        return handle;
    }

    @org.junit.jupiter.params.ParameterizedTest
    @org.junit.jupiter.params.provider.NullSource
    @org.junit.jupiter.params.provider.ValueSource(longs=28)
    void engagePrivateSourceRequiresExactOperatorPin(Long approvedId, @org.junit.jupiter.api.io.TempDir Path root) throws Exception {
        openChat(root,approvedId);
        mvc.perform(chat(room+"/specialist-approvals",Map.of("query",question))).andExpect(status().isForbidden());
        verify(links,never()).preparePrivate(any(),any(),any(),any());
    }

    @Test
    void connectedChatRejectsRelinkDuringRenewalBeforeUsageOrSend(
            @org.junit.jupiter.api.io.TempDir Path root) throws Exception {
        linkedChat(root);
        assertThat(history.repositoryChat(owner,engage.getProductId())).isTrue();
        assertThat(history.repositoryChat(owner,UUID.randomUUID())).isFalse();
        doAnswer(call -> {
            db.update("update review_github_links set link_id=? where owner_id=?",UUID.randomUUID(),owner.getId());
            return null;
        }).when(links).preparePrivate(any(),any(),any(),any());
        mvc.perform(chat(room+"/messages",Map.of("query",question)).header("Idempotency-Key","stale"))
                .andExpect(status().isForbidden());
        verify(runtime,never()).exchange(anyString(),any(),any(),anyString(),anyInt());
        assertThat(db.queryForObject("select count(*) from review_allowance_starts where owner_id=?",
                Integer.class,owner.getId())).isZero();
        assertThat(db.queryForObject("select count(*) from review_tracking_sessions where conversation_digest=?",
                Integer.class,hash(room.substring(room.lastIndexOf('/')+1)))).isZero();
    }

    private void linkedChat(Path root) throws Exception {
        config.setAdaptiveDiscovery(true);
        config.setAdaptiveRelease(config.getReleaseId());
        config.setAdaptiveRevision(config.getBindingRevision());
        config.setAdaptiveTurnSeconds(140);
        config.setExtendedRepositoryReview(true);
        config.setManagerProjection("shadow");
        config.setAdaptiveFollowUps(true);
        config.setTrackOnlyChat(true);
        config.setRepositoryChatSkill("SK_LIB_PERFORMANCE");
        openChat(root,27L);
    }

    @Test
    void connectedChatReusesRepositoryAccessButNeverARequestOrAReplacedLink(
            @org.junit.jupiter.api.io.TempDir Path root) throws Exception {
        linkedChat(root);
        String id = room.substring(room.lastIndexOf('/')+1);
        String send = room+"/messages";
        assertThat(ok(chat(CHAT+"/history",null))).containsEntry("repositoryChat",true).containsEntry("canStart",true);
        verify(links,never()).preparePrivate(any(),any(),any(),any());
        mvc.perform(chat(room+"/specialist-approvals",Map.of("query",question))).andExpect(status().isForbidden());
        for (String field : List.of("specialistApprovalHandle","revision","skill","grant","trackingConsent"))
            mvc.perform(chat(send,Map.of("query",question,field,"forged")).header("Idempotency-Key","first"))
                    .andExpect(status().isBadRequest());
        String work = "parent";
        for (String key : List.of("first","second")) {
            String msg = question + key;
            var response = ok(chat(send,Map.of("query",msg)).header("Idempotency-Key",key));
            assertThat(json(response)).doesNotContain("reviewGrantRef","snapshotRef","approvalHandle");
            assertThat(ok(chat(send,Map.of("query",msg)).header("Idempotency-Key",key))).isEqualTo(response);
            mvc.perform(chat(send,Map.of("query","changed")).header("Idempotency-Key",key)).andExpect(status().isConflict());
            mvc.perform(chat(send,Map.of("query",msg)).header("Idempotency-Key","racing")).andExpect(status().isConflict());
            doReturn(Map.of("success",true,"type","WORK_STATUS","workId",work,"conversationId",id,
                    "goal",Map.of("state","CANCELLED","terminal",true))).when(runtime)
                    .exchange(endsWith("/work/"+work),isNull(),isNull(),anyString(),eq(200));
            ok(chat(room+"/work/"+work,null));
            work = "parent2";
            doReturn(Map.of("success",true,"type","WORK_ACCEPTED","workId",work,"conversationId",id,
                    "goal",Map.of("state","ACTIVE"))).when(runtime)
                    .exchange(endsWith("/messages"),anyString(),anyMap(),anyString(),eq(202));
        }
        assertThat(db.queryForObject("select count(*) from engage_approvals where conversation_id=?",Integer.class,id)).isZero();
        assertThat(db.queryForObject("""
                select count(distinct s.tracking_session) from review_allowance_starts s
                join review_tracking_sessions t on s.tracking_session=t.session_digest
                where s.owner_id=? and t.conversation_digest=? and worker_micros=0 and month_start is null
                """,Integer.class,owner.getId(),hash(id))).isEqualTo(2);
        db.update("update review_github_links set link_id=? where owner_id=?",UUID.randomUUID(),owner.getId());
        assertThat(ok(chat(CHAT+"/history",null))).containsEntry("canStart",false);
        mvc.perform(chat(send,Map.of("query",question)).header("Idempotency-Key","third")).andExpect(status().isForbidden());
        db.update("delete from review_github_links where owner_id=?",owner.getId());
        assertThat(ok(chat(CHAT+"/history",null))).containsEntry("canStart",false);
        mvc.perform(chat(send,Map.of("query",question)).header("Idempotency-Key","fourth")).andExpect(status().isForbidden());
        verify(links,times(2)).preparePrivate(any(),any(),any(),any());
        verify(runtime,times(2)).exchange(endsWith("/messages"),anyString(),anyMap(),anyString(),eq(202));
    }

    @Test
    void engagePrivateRenewsAtSendOnlyAndNeverResumesAfterDisconnect(@org.junit.jupiter.api.io.TempDir Path root) throws Exception {
        openChat(root,27L);
        var handle = approveChat();
        String send = room+"/messages";
        var body = Map.of("query",question,"specialistApprovalHandle",handle);
        mvc.perform(chat(send,Map.of("query","changed","specialistApprovalHandle",handle))
                .header("Idempotency-Key","send")).andExpect(status().isForbidden());
        verify(links,never()).preparePrivate(any(),any(),any(),any());
        var response = ok(chat(send,body).header("Idempotency-Key","send"));
        assertThat(json(response)).doesNotContain("ghs_","privateBinding","reviewGrantRef","snapshotRef");
        assertThat(ok(chat(send,body).header("Idempotency-Key","send"))).isEqualTo(response);
        verify(links).preparePrivate(any(),any(),any(),any());
        assertThat(db.queryForObject("select count(*) from review_allowance_starts where owner_id=?",Integer.class,owner.getId())).isOne();
        var path = room+"/work/parent/control";
        var resume = Map.of("command","RESUME","requestRevision",1);
        ok(chat(path,resume).header("Idempotency-Key","first"));
        db.update("delete from review_github_links where owner_id=?",owner.getId());
        mvc.perform(chat(path,resume).header("Idempotency-Key","second")).andExpect(status().isForbidden());
        ok(chat(path,Map.of("command","CANCEL","requestRevision",2)).header("Idempotency-Key","cancel"));
    }

    @org.junit.jupiter.params.ParameterizedTest
    @org.junit.jupiter.params.provider.ValueSource(strings={"relinked","denied","race","missing"})
    void engagePrivateAccessFailureNeverAdmitsOrUsesCachedAccess(String scenario,
              @org.junit.jupiter.api.io.TempDir Path root) throws Exception {
        openChat(root,27L);
        var body = Map.of("query",question,"specialistApprovalHandle",approveChat());
        Runnable relink = () -> db.update("update review_github_links set link_id=? where owner_id=?", UUID.randomUUID(),owner.getId());
        if (scenario.equals("relinked")) relink.run();
        else doAnswer(call -> {
            if (scenario.equals("missing")) return null;
            config.githubAccess(owner.getId(),engage.getProductId()).publish("team/private",
                    new ReviewGitHubClient.Grant("ghs_"+"x".repeat(30),27L,Instant.now().plusSeconds(3000)));
            if (scenario.equals("denied")) throw denied();
            relink.run();
            return null;
        }).when(links).preparePrivate(any(),any(),any(),any());
        for (String key : List.of("send","second")) {
            mvc.perform(chat(room+"/messages",body).header("Idempotency-Key",key)).andExpect(status().isForbidden());
        }
        verify(links,times(scenario.equals("relinked")?0:1)).preparePrivate(any(),any(),any(),any());
        verify(runtime,never()).exchange(anyString(),any(),any(),anyString(),anyInt());
        assertThat(db.queryForObject("select count(*) from review_allowance_starts where owner_id=?",Integer.class,owner.getId())).isZero();
        assertThat(db.queryForObject("select count(*) from review_grants where owner_target='engage'",Integer.class)).isZero();
        ok(chat(room+"/specialist-approvals",Map.of("query",question)));
    }

    @Test
    void engageOwnerApprovesBeforeSendAndCanRestoreThenControlOnlyThatWork() throws Exception {
        openChat();
        var handle = approveChat();
        String send = room+"/messages";
        var body = Map.of("query",question,"specialistApprovalHandle",handle);
        mvc.perform(chat(send,Map.of("query",question.strip(),"specialistApprovalHandle",handle)).header("Idempotency-Key","send"))
                .andExpect(status().isForbidden());
        var result = ok(chat(send,body).header("Idempotency-Key","send"));
        assertThat(result).containsEntry("workId","parent");
        assertThat(json(result)).doesNotContain("not reviewed","rpa1.","Private test brief",handle);
        assertThat(ok(chat(send,body).header("Idempotency-Key","send"))).isEqualTo(result);
        mvc.perform(chat(send,body).header("Idempotency-Key","other")).andExpect(status().isConflict());
        mvc.perform(chat(send,Map.of("query",question)).header("Idempotency-Key","send")).andExpect(status().isConflict());
        String ref = db.queryForObject("select grant_ref from review_grants where owner_target='engage'",String.class);
        mvc.perform(as(owner,get(OWNER+"/"+ref))).andExpect(status().isForbidden());
        assertThat(ok(as(owner,get(REVIEWS).param("productId",engage.getProductId().toString())
                .param("repositoryId",engage.getSourceId().toString()))).get("recent")).isEqualTo(List.of());
        assertThat(ok(chat(CHAT+"/conversations",Map.of()))).containsEntry("workId","parent");
        mvc.perform(chat(room+"/work/wrong",null)).andExpect(status().isForbidden());
        ok(chat(room+"/work/parent",null));
        var control = Map.of("command","RESUME","requestRevision",1,"directive",Map.of("query","Different follow up"));
        ok(chat(room+"/work/parent/control",control).header("Idempotency-Key","control"));
        ok(chat(room+"/work/parent/control",control).header("Idempotency-Key","control"));
        var headers = org.mockito.ArgumentCaptor.forClass(String.class);
        verify(runtime,times(3)).exchange(anyString(),nullable(String.class),nullable(Map.class),headers.capture(),anyInt());
        assertThat(headers.getAllValues().stream().map(header -> object(Base64.getUrlDecoder().decode(
                header.split("\\.")[1])).get("scopes")).distinct().toList()).hasSize(1);
        assertThat(db.queryForObject("select count(*) from review_allowance_starts where owner_id=?",Integer.class,owner.getId())).isOne();
        verify(runtime,never()).start(any());
    }

    @Test
    void engageWaitingWorkReopensAndOnlyStoresTheTerminalAnswerOnce() throws Exception {
        openChat();
        var body = Map.of("query",question,"specialistApprovalHandle",approveChat());
        var accepted = ok(chat(room+"/messages",body).header("Idempotency-Key","send"));
        var conversation = accepted.get("conversationId");
        var waiting = Map.of("state","WAITING_FOR_INPUT","canResume",true,"terminal",false,
                "questions", List.of("Which list?"), "answer","not reviewed");
        var complete = Map.of("state","COMPLETE","terminal",true,"reviewedByManager",true,"answer","Reviewed result");
        doReturn(Map.of("success",true,"type","WORK_STATUS","conversationId",conversation,"workId","parent","goal",waiting),
                 Map.of("success",true,"type","WORK_STATUS","conversationId",conversation,"workId","parent","goal",complete))
                .when(runtime).exchange(endsWith("/work/parent"),isNull(),isNull(),anyString(),eq(200));
        var work = room+"/work/parent";
        var paused = ok(chat(work,null));
        assertThat(json(paused)).contains("Which list?").doesNotContain("not reviewed");
        assertThat(ok(chat(CHAT+"/conversations",Map.of()))).containsEntry("workId","parent");
        assertThat(ok(chat(room+"/messages",body).header("Idempotency-Key","send"))).isEqualTo(accepted);
        mvc.perform(chat(room+"/messages",body).header("Idempotency-Key","again")).andExpect(status().isConflict());
        var done = ok(chat(work,null));
        assertThat(done).containsEntry("goal",complete);
        assertThat(ok(chat(work,null))).isEqualTo(done);
        assertThat(ok(chat(CHAT+"/conversations",Map.of()))).doesNotContainKey("workId");
        verify(runtime,times(1)).exchange(endsWith("/messages"),eq("send"),anyMap(),anyString(),eq(202));
        verify(runtime,times(2)).exchange(endsWith("/work/parent"),isNull(),isNull(),anyString(),eq(200));
        assertThat(db.queryForObject("select count(*) from review_allowance_starts where owner_id=?",Integer.class,owner.getId())).isOne();
    }

    @Test
    void engageTimeoutKeepsOnlyOneGrantAndNoReplayUntilReconciled() throws Exception {
        openChat();
        var body = Map.of("query",question,"specialistApprovalHandle",approveChat());
        doThrow(ReviewRuntimeClient.unavailable()).when(runtime).exchange(endsWith("/messages"),eq("key"),anyMap(),anyString(),eq(202));
        mvc.perform(chat(room+"/messages",body).header("Idempotency-Key","key")).andExpect(status().isBadGateway());
        for (String key : List.of("key","replacement"))
            mvc.perform(chat(room+"/messages",body).header("Idempotency-Key",key)).andExpect(status().isConflict());
        verify(runtime,times(1)).exchange(anyString(),anyString(),anyMap(),anyString(),anyInt());
        assertThat(db.queryForObject("select count(*) from review_grants where owner_target='engage'",Integer.class)).isOne();
    }

    @Test
    void engageParentFinishAllowsOnlyPinnedCleanupAndNoEarlySlotReuse() throws Exception {
        openChat();
        db.update("update review_allowances set monthly_starts=2,daily_starts=2 where owner_id=?",owner.getId());
        var body = Map.of("query",question,"specialistApprovalHandle",approveChat());
        ok(chat(room+"/messages",body).header("Idempotency-Key","send"));
        ref = db.queryForObject("select grant_ref from review_grants where owner_target='engage'",String.class);
        grant = Map.of("snapshotRef", grants.lock(ref).snapshotRef());
        var allowed = ok(signed(AUTH,authorization()));
        evidence = (String)((List<?>)allowed.get("evidenceScope")).getFirst();
        var receipt = sourceTool("start",start());
        doReturn(Map.of("success",true,"type","WORK_STATUS","workId","parent","goal",Map.of("state","CANCELLED","terminal",true,
                "requestRevision",1),"conversationId",room.substring(room.lastIndexOf('/')+1)))
                .when(runtime).exchange(endsWith("/work/parent"),isNull(),isNull(),anyString(),eq(200));
        ok(chat(room+"/work/parent",null));
        ok(chat(room+"/work/parent",null));
        assertThat(ok(signed(AUTH,authorization()))).isEqualTo(allowed);
        assertThat(ReviewAllowance.note(db,owner.getId(),200000)).contains("in progress");
        assertThatThrownBy(() -> commands.execute(ReviewTool.STEER,steer(receipt))).hasMessageContaining("403");
        var cancel = args("stop");
        cancel.put("reason","Parent cancelled");
        cancel.put("jobId",receipt.get("jobId"));
        assertThat(sourceTool("cancel",cancel)).containsEntry("status","cancelled");
        assertThat(ReviewAllowance.note(db,owner.getId(),200000)).contains("in progress");
        when(delivery.post(any(),any())).thenReturn(new ReviewDelivery.Result("confirmed",false,0));
        outbox.deliverNext();
        assertThat(ok(signed(AUTH,authorization()))).isEqualTo(allowed);
        assertThat(ReviewAllowance.note(db,owner.getId(),200000)).isNull();
        assertThat(grants.lock(ref).outcome()).isNull();
        assertThat(db.queryForObject("select reserved_micros from review_pilot_budget",Integer.class)).isEqualTo(200000);
    }

    @Test
    void engageCancelClosesWorkAndReplaysLateRequestsWithoutStartingAgain() throws Exception {
        openChat();
        ok(chat(room+"/messages",Map.of("query",question)).header("Idempotency-Key","send"));
        String work = room+"/work/parent";
        var control = Map.of("command","CANCEL","requestRevision",1);
        doReturn(Map.of("success",true,"type","WORK_STATUS","workId","parent","goal",Map.of("state","CANCELLED","terminal",true),
                "conversationId", room.substring(room.lastIndexOf('/')+1)))
                .when(runtime).exchange(endsWith("/control"),eq("cancel"),anyMap(),anyString(),eq(200));
        var done = ok(chat(work+"/control",control).header("Idempotency-Key","cancel"));
        assertThat(ok(chat(CHAT+"/conversations",Map.of()))).doesNotContainKey("workId");
        assertThat(ok(chat(work,null))).isEqualTo(done);
        assertThat(ok(chat(work+"/control",control).header("Idempotency-Key","cancel"))).isEqualTo(done);
        verify(runtime,times(2)).exchange(anyString(),anyString(),anyMap(),anyString(),anyInt());
    }

    @Test
    void engageStaleOrDeclinedConsentNeverAdmitsWork() throws Exception {
        openChat();
        String path = room+"/specialist-approvals";
        var pending = ok(chat(path, Map.of("query",question)));
        var preview = ok(chat(path+"/review",null));
        ok(chat(path+"/decision",Map.of("decisionId",preview.get("decisionId"),"approve",false)));
        assertThat(ok(chat(path+"/status",Map.of("approvalHandle",pending.get("approvalHandle"))))).containsEntry("state","DECLINED");
        mvc.perform(chat(room+"/messages",Map.of("query",question,"specialistApprovalHandle",pending.get("approvalHandle")))
                .header("Idempotency-Key","no")).andExpect(status().isForbidden());
        String handle = approveChat();
        db.update("update engage_approvals set expires_at=0 where handle_hash=?",hash(handle));
        assertThat(ok(chat(path+"/status",Map.of("approvalHandle",handle)))).containsEntry("state","EXPIRED");
        mvc.perform(chat(room+"/messages",Map.of("query",question,"specialistApprovalHandle",handle))
                .header("Idempotency-Key","expired")).andExpect(status().isForbidden());
        verify(runtime,never()).exchange(anyString(),anyString(),anyMap(),anyString(),anyInt());
    }

    @Test
    void engageInternalHasNoGrantAndRequiresPrivateSessionAndCsrf() throws Exception {
        openChat();
        String send = room+"/messages";
        var message = Map.of("query",question);
        mvc.perform(chat(send,message)).andExpect(status().isBadRequest());
        mvc.perform(chat(send,Map.of("query",question,"reviewGrantRef","x")).header("Idempotency-Key","k"))
                .andExpect(status().isBadRequest());
        mvc.perform(chat(CHAT+"/conversations/other/messages",message).header("Idempotency-Key","k"))
                .andExpect(status().isForbidden());
        mvc.perform(post(send).cookie(cookie).header("Origin",ORIGIN).contentType("application/json").content(json(message)))
                .andExpect(status().isForbidden());
        ok(chat(send,message).header("Idempotency-Key","k"));
        verify(runtime).exchange(endsWith("/messages"),eq("k"),eq(Map.of("query",question,"applicationTask","CONVERSATION",
                "specialistApprovals", List.of())),startsWith("Bearer rpa1."),eq(202));
        assertThat(db.queryForObject("select count(*) from review_grants where owner_target='engage'",Integer.class)).isZero();
        mvc.perform(chat(CHAT+"/logout",Map.of())).andExpect(status().isOk());
        mvc.perform(chat(CHAT+"/conversations",Map.of())).andExpect(status().isForbidden());
    }

    private ReviewRepository engineeringSource(int allowance, int pool) throws Exception {
        config.setPilotId("repo");
        config.setConnectedRepositories(true);
        config.setSkillStudioEnabled(true);
        var target = connectFixture((UUID) approval.get("productId"), "team/orders", "a".repeat(40),
                as(owner, post(REVIEWS + "/repositories")));
        db.update("update review_allowances set monthly_worker_micros=?,daily_worker_micros=? where owner_id=?",
                allowance, allowance, owner.getId());
        db.update("""
                insert into review_pilot_budget(singleton,pilot_id,binding_id,ceiling_micros,source_scope_hash,source_last_seen)
                values(1,'repo','pilot',?,?,?)
                """, pool, config.admissionScope(ReviewProperties.Mode.SOURCE), System.currentTimeMillis());
        publishLibrary();
        var summary = Map.<String,Object>of("runId", "run", "status", "RUNNING", "revision", 1);
        when(runtime.start(any())).thenReturn(summary);
        when(runtime.status("run")).thenReturn(summary);
        return target;
    }

    private void publishLibrary() {
        config.setSkillStudioEnabled(true);
        StudioLibrary.seed(db);
        db.update("update review_pilot_budget set studio_seen_at=source_last_seen");
    }

    private static final List<String> LIBRARY = ReviewPlan.SUPPORTED.stream().map(StudioLibrary::area).sorted().toList();

    private void selectPublished(Map<String,Object> request, List<String> areas) {
        request.put("reviewAreas", areas);
        var digests = new HashMap<String,String>();
        for (var skill : StudioCatalog.offers(db,config))
            if (areas.contains(skill.area())) digests.put(skill.area(), skill.digest());
        request.put("approvedSkillDigests", digests);
    }

    private Map<String,Object> engineeringRequest(ReviewRepository target, List<String> areas) {
        var request = selection();
        request.remove("scanId");
        request.put("evidenceIds", List.of(target.source().repositoryId()));
        request.put("approvedCodexSnapshot", target.digest());
        request.put("approvedSourceRevision", target.revision());
        request.put("approveNativeCheckout", true);
        if (areas != null) selectPublished(request, areas);
        request.put("approvedReservationMicros", config.admissionReservation(ReviewProperties.Mode.SOURCE,
                ReviewPlan.approved(areas, true)));
        return request;
    }

    private void capacity(ReviewRepository target, List<String> areas, int max) throws Exception {
        var options = get(REVIEWS).param("productId", approval.get("productId").toString())
                .param("repositoryId", target.sourceId().toString());
        mvc.perform(as(owner, options)).andExpect(status().isOk())
                .andExpect(jsonPath("$.availableAreas").value(org.hamcrest.Matchers.equalTo(areas)))
                .andExpect(jsonPath("$.reviewPackages.length()").value(ReviewPackage.forCatalogue(areas).size()))
                .andExpect(jsonPath("$.maxReviewAreas").value(max)).andExpect(jsonPath("$.maxAreas").value(max))
                .andExpect(jsonPath("$.sourceAvailable").value(max > 0));
        if (areas.isEmpty()) return;
        mvc.perform(as(owner, get(REVIEWS).param("productId", approval.get("productId").toString())
                        .param("repositoryId", target.sourceId().toString())))
                .andExpect(jsonPath("$.reservationMicrosPerTurn").value(config.isExtendedRepositoryReview() ? 300000 : 100000))
                .andExpect(jsonPath("$.reservationStarts").value(1)).andExpect(jsonPath("$.timeLimitSeconds").value(900))
                .andExpect(jsonPath("$.sourceAvailable").value(max > 0));
    }

    private Map<String,Object> adaptiveChoice(Map<String,Object> receipt,int seq,String option) {
        var event=object(db.queryForObject("select payload from review_events where grant_ref=? and seq=?",
                String.class,ref,seq));
        var data=object(json(event.get("data")));
        var command=steer(receipt);
        command.put("commandId","decision-"+seq);
        command.put("expectedJobRevision",data.get("jobRevision"));
        command.put("respondingToCommandId",data.get("respondingToCommandId"));
        command.put("eventId",event.get("eventId"));
        command.put("eventSeq",seq);
        command.put("option",option);
        if (option.equals("FINISH")) command.remove("instruction");
        if (option.equals("FOLLOW_UP")) {
            command.put("resultRefs",((List<?>)data.get("results")).stream().limit(1).map(value->{
                var item=object(json(value));
                return Map.of("ref",item.get("ref"),"revision",item.get("revision"));
            }).toList());
        }
        return command;
    }

    @org.junit.jupiter.params.ParameterizedTest
    @org.junit.jupiter.params.provider.ValueSource(strings={"direct-finish","chat-finish","direct-follow","chat-follow",
            "direct-late","direct-overflow","chat-oversize","direct-expand","chat-expand","direct-discover","chat-discover",
            "direct-full","chat-private-discover","chat-private-relinked-discover","chat-private-tracking-discover",
            "chat-private-tracking-no-budget-discover","chat-private-linked-tracking-discover","chat-private-linked-discover",
            "chat-private-linked-catalog-tracking-discover","chat-private-linked-catalog-full",
            "chat-private-linked-catalog-published-tracking-discover","chat-private-linked-catalog-rejected-tracking-discover",
            "chat-private-linked-catalog-published-astra-tracking-discover",
            "chat-private-linked-catalog-published-astra-tracking-echo-discover",
            "chat-private-linked-catalog-published-astra-tracking-echo-expand",
            "chat-private-linked-catalog-reselect-tracking-discover",
            "direct-citations","chat-citations","direct-citations-expand","chat-citations-expand",
            "direct-same-site-expand","chat-same-site-expand"})
    void adaptiveReviewUsesOneGrantAndDurableSignedReceipt(String scenario,
            @org.junit.jupiter.api.io.TempDir Path root) throws Exception {
        boolean chat=scenario.startsWith("chat");
        boolean sameSite=scenario.contains("same-site");
        if (sameSite) Files.writeString(Files.createDirectory(root.resolve("api")).resolve("Inbox.java"),"read();");
        boolean tracking=scenario.contains("tracking");
        boolean linked=scenario.contains("-linked-");
        boolean selecting = scenario.contains("-catalog-");
        boolean echo = scenario.contains("-echo-");
        boolean dynamic = scenario.contains("-published-") || scenario.contains("-rejected-");
        if (dynamic) config.setRepositoryChatPublished(true);
        else if (selecting) config.setRepositoryChatCatalog(List.of("SK_LIB_RELIABILITY","SK_LIB_PERFORMANCE","SK_LIB_SQL_QUERIES"));
        else if (linked) config.setRepositoryChatSkill("SK_LIB_PERFORMANCE");
        boolean noBudget=scenario.contains("no-budget");
        config.setTrackOnlyChat(tracking);
        boolean astra = scenario.contains("-astra-");
        if (astra) config.setTrackedChatModel("gpt-6.3-astra");
        boolean empty=scenario.endsWith("discover");
        boolean full=scenario.endsWith("full");
        boolean citations=scenario.contains("citations");
        boolean noAdditional=scenario.endsWith("citations");
        boolean discovery=empty || full || scenario.endsWith("expand") || citations;
        boolean follow=discovery && !full || scenario.endsWith("follow");
        config.setAdaptiveDiscovery(discovery);
        config.setAdaptiveRelease(config.getReleaseId());
        config.setAdaptiveRevision(config.getBindingRevision());
        config.setExtendedRepositoryReview(true);
        config.setAdaptiveTurnSeconds(140);
        config.setAdaptiveDeadlineSeconds(600);
        config.setManagerProjection("shadow");
        config.setAdaptiveFollowUps(true);
        deadline=Instant.now().plusSeconds(598).toString();
        if (chat) {
            if (scenario.startsWith("chat-private-")) openChat(Files.createDirectory(root.resolve("grants")),27L);
            else openChat();
            if (tracking && !linked) {
                String conversation = room.substring(room.lastIndexOf('/')+1);
                var source = repositories.require(owner.getId(),engage.getProductId(),engage.getSourceId());
                var skill = StudioCatalog.offers(db,config).stream()
                        .filter(card -> card.area().equals("SK_LIB_PERFORMANCE")).findFirst().orElseThrow();
                String scope = ReviewTracking.scope(config,owner.getId(),engage.getProductId(),source.digest(),skill);
                mvc.perform(chat(room+"/specialist-approvals",Map.of("query",question))).andExpect(status().isForbidden());
                db.update("""
                        insert into review_tracking_sessions(session_digest,scope_digest,expires_at,approval_ref)
                        values(?,?,?,'exercise')
                        """,hash(conversation),scope,System.currentTimeMillis()+1200000);
                var pin = ReviewTracking.available(db,config,conversation);
                assertThatThrownBy(() -> ReviewTracking.available(db,config,UUID.randomUUID().toString()))
                        .isInstanceOf(ResponseStatusException.class);
                assertThat(pin.matches(config,UUID.randomUUID(),engage.getProductId(),source.digest(),skill)).isFalse();
                assertThat(pin.matches(config,owner.getId(),engage.getProductId(),hash("wrong revision"),skill)).isFalse();
                assertThat(pin.matches(config,owner.getId(),UUID.randomUUID(),source.digest(),skill)).isFalse();
                assertThat(pin.matches(config,owner.getId(),engage.getProductId(),source.digest(),
                        StudioCatalog.offers(db,config).stream().filter(card -> !card.equals(skill)).findFirst().orElseThrow())).isFalse();
                assertThatThrownBy(() -> pin.requireActive(pin.expiresAt()+1)).isInstanceOf(ResponseStatusException.class);
                db.update("update review_tracking_sessions set expires_at=? where session_digest=?",
                        System.currentTimeMillis()+5000,hash(conversation));
                assertThatThrownBy(() -> ReviewTracking.available(db,config,conversation)).isInstanceOf(ResponseStatusException.class);
                db.update("update review_tracking_sessions set expires_at=? where session_digest=?",pin.expiresAt(),hash(conversation));
                db.update("update review_pilot_budget set reserved_micros=ceiling_micros");
                if (noBudget) {
                    db.update("delete from review_allowances where owner_id=?",owner.getId());
                    assertThat(ReviewAllowance.note(db,owner.getId(),1)).contains("No review allowance");
                    assertThat(ReviewAllowance.capacity(db,owner.getId(),0,pin).reason()).isNull();
                } else {
                    db.update("update review_allowances set monthly_worker_micros=1, daily_worker_micros=1 where owner_id=?",owner.getId());
                    // A settled ordinary review has consumed both quotas. Preview and
                    // Send must still work only for the independently pinned chat.
                    UUID previous = UUID.randomUUID();
                    db.update("update review_grants set owner_request_id=?, outcome='completed' where grant_ref=?",previous,ref);
                    db.update("""
                            insert into review_allowance_starts(owner_id,request_id,month_start,started_at_utc,worker_micros)
                            select owner_id,?,month_start,?,1 from review_allowances where owner_id=?
                            """,previous,java.time.LocalDateTime.now(java.time.ZoneOffset.UTC),owner.getId());
                    assertThat(ReviewAllowance.note(db,owner.getId(),1)).contains("starts for this month");
                    assertThat(ReviewAllowance.capacity(db,owner.getId(),0,pin).reason()).isNull();
                    db.update("update review_allowances set monthly_starts=2,monthly_worker_micros=2 where owner_id=?",owner.getId());
                    assertThat(ReviewAllowance.note(db,owner.getId(),1)).contains("starts for today");
                    assertThat(ReviewAllowance.capacity(db,owner.getId(),0,pin).reason()).isNull();
                    db.update("update review_allowances set monthly_starts=1,monthly_worker_micros=1 where owner_id=?",owner.getId());
                }
            }
            ok(chat(room+"/messages",linked ? Map.of("query",question) : Map.of("query",question,"specialistApprovalHandle",approveChat()))
                    .header("Idempotency-Key","only-send"));
            ref=db.queryForObject("select grant_ref from review_grants where owner_target='engage'",String.class);
            if (selecting) {
                assertThat(grants.lock(ref).plan().catalog()).isTrue();
                verify(runtime).exchange(endsWith("/messages"),eq("only-send"),argThat(body ->
                        json(body).contains(ChatSkills.objective(question).split("Owner intent")[0])
                                && json(body).contains(json(ChatSkills.objective(question)))
                                && !json(body).contains("SK_LIB_")),anyString(),eq(202));
            }
            if (tracking) {
                String conversation = room.substring(room.lastIndexOf('/')+1);
                assertThatThrownBy(() -> ReviewTracking.available(db, config, conversation))
                        .isInstanceOf(ResponseStatusException.class);
                String session = grants.lock(ref).trackingSession();
                if (linked) assertThat(session).isNotEqualTo(hash(conversation));
                else assertThat(session).isEqualTo(hash(conversation));
                assertThat(ReviewTracking.find(db,config,session).belongsTo(conversation)).isTrue();
                assertThat(grants.lock(ref).sourceBudgetMicros()).isZero();
                assertThat(db.queryForObject("""
                        select count(*) from review_allowance_starts where owner_id=? and tracking_session=?
                            and month_start is null and worker_micros=0
                        """,Integer.class,owner.getId(),session)).isOne();
                if (noBudget) allowOneReview(owner.getId());
                // Restoring normal mode cannot lose an ordinary slot to a tracked run.
                db.update("""
                        update review_allowances set monthly_starts=2,daily_starts=2,
                            monthly_worker_micros=2,daily_worker_micros=2 where owner_id=?
                        """,owner.getId());
                assertThat(ReviewAllowance.note(db,owner.getId(),1)).contains("in progress");
            }
            grant=Map.of("snapshotRef",grants.lock(ref).snapshotRef());
            evidence=(String)((List<?>)ok(signed(AUTH,authorization())).get("evidenceScope")).getFirst();
        } else {
            var request=engineeringRequest(engineeringSource(900000,900000),List.of("SK_LIB_PERFORMANCE"));
            request.put("retainFindings",true);
            request.put("approvedDecisionProfile",AdaptivePolicy.pin(config));
            approvedSource(request);
        }
        var pin=grants.connectedSource(grants.lock(ref));
        var session=mock(CodexSession.class);
        when(session.ready()).thenReturn(true);
        when(provider.ready()).thenReturn(true);
        var thread=UUID.randomUUID();
        var calls=new java.util.concurrent.atomic.AtomicInteger();
        try (var ignored=mockConstruction(CodexReadiness.class,(reviewer,context)->{
            when(reviewer.ready()).thenReturn(true);
            when(reviewer.review(any(),any())).thenAnswer(invocation->{
                CodexReadiness.Task task=invocation.getArgument(0);
                task.adaptive().check(task);
                if (selecting) {
                    var prompt=RepositorySession.prompt(task,pin).text();
                    if (echo && task.adaptive().followUp()) {
                        assertThat(task.instruction()).isEqualTo("Check another path.");
                        assertThat(prompt).contains("Check another path.");
                    }
                    assertThat(prompt).doesNotContain("SKILLS=","SK_LIB_RELIABILITY","reviewMethod\"");
                    if (task.phase().equals("OVERVIEW")) assertThat(prompt).doesNotContain("reviewMethods");
                    else {
                        assertThat(prompt).contains("reviewMethods","SK_CHAT_REVIEW")
                                .doesNotContain("altered after admission","id: LIB_RELIABILITY");
                        assertThat(task.chatSelection().skills().stream().map(s->s.card().area()).toList())
                                .isEqualTo(full?List.of("SK_LIB_SQL_QUERIES"):List.of("SK_LIB_SQL_QUERIES","SK_LIB_PERFORMANCE"));
                        for (var skill:task.chatSelection().skills()) assertThat(prompt).contains(json(skill.markdown()));
                    }
                }
                if (sameSite) assertThat(task.validateFindings()).isFalse();
                if (tracking) {
                    var budget=(ReviewProperties.RepositoryBudget)context.arguments().getLast();
                    assertThat(budget.micros).isZero();
                    assertThat(budget.model).isEqualTo(astra ? "gpt-6.3-astra" : CodexReadiness.MODEL);
                    budget.recorder.accept(new RepositoryTurn.Usage(1,budget.model,500,50,10,5,true));
                }
                assertThat(task.thread()).isEqualTo(calls.getAndIncrement()==0?null:thread);
                var result=new HashMap<String,Object>();
                result.put("revision",pin.revision());
                result.put("topic",task.phase());
                result.put("findings",List.of());
                if (scenario.endsWith("overflow")) result.put("summary","\u754c".repeat(3000));
                if (scenario.endsWith("oversize")) result.put("summary","a".repeat(4097));
                if (task.adaptive().followUp()) {
                    result.put("revisions",task.adaptive().targets().stream().map(target->Map.of("ref",target.get("ref"),"revision",1,
                            "relation",citations?"supports":"insufficient","reason","No query log is available.",
                            "path",citations?ReviewOutcomeInboxTest.PATH:"","line",citations?81:0)).toList());
                }
                if (!task.phase().equals("OVERVIEW")) {
                    int count=full?12:empty?0:discovery?3:1;
                    if (task.adaptive().followUp()) count=empty?3:discovery&&!noAdditional?1:0;
                    assertThat(task.adaptive().remaining()).isGreaterThanOrEqualTo(count);
                    result.put("findings",java.util.stream.IntStream.range(0,count).mapToObj(i->{
                        var issue=ReviewSourceTest.issue();
                        if (full) issue.put("verify","Compare results and query counts before and after changing the query.");
                        issue.put("path",citations?ReviewOutcomeInboxTest.PATH:"api/Inbox.java");
                        issue.put("line",sameSite?1:i+1+(task.adaptive().followUp()?10:0));
                        if (sameSite) {
                            issue.remove("file");
                            issue.put("title",task.adaptive().followUp()?"Further finding":"Finding "+i);
                            if (i==0) issue.put("impact","Bearer sample");
                        }
                        return issue;
                    }).toList());
                    if (sameSite) {
                        result.remove("revision");
                        result.remove("topic");
                        var observation=NativeFindings.validateTurn(root,pin,task,json(result),false);
                        return Optional.of(new CodexReadiness.Result(thread,observation,500,50));
                    }
                }
                return Optional.of(new CodexReadiness.Result(thread,json(result),500,50));
            });
        })) {
            var beyond=start();
            beyond.put("deadline",Instant.now().plusSeconds(610).toString());
            assertThatThrownBy(()->commands.execute(ReviewTool.START,beyond)).isInstanceOf(ResponseStatusException.class);
            assertThat(grants.lock(ref).jobId()).isNull();
            var receipt=commands.execute(ReviewTool.START,start());
            if (tracking) {
                db.update("update review_tracking_sessions set revoked=true where session_digest=?",grants.lock(ref).trackingSession());
                assertThatThrownBy(() -> ReviewTracking.find(db,config,grants.lock(ref).trackingSession())
                        .requireActive(grants.lock(ref).deadline())).isInstanceOf(ResponseStatusException.class);
                db.update("update review_tracking_sessions set revoked=false where session_digest=?",grants.lock(ref).trackingSession());
            }
            var instance=privateWorker();
            ReflectionTestUtils.setField(instance,"connectedSession",session);
            when(session.root()).thenReturn(root);
            Path checkout=java.nio.file.Files.createDirectory(root.resolve("repo-"+receipt.get("jobId")));
            Path tree=java.nio.file.Files.createDirectory(root.resolve("workspace-"+receipt.get("jobId")));
            Path home=java.nio.file.Files.createDirectory(root.resolve(receipt.get("jobId").toString()));
            Path other=java.nio.file.Files.createDirectory(root.resolve("repo-"+UUID.randomUUID()));
            instance.reapSettled();
            assertThat(checkout).exists();
            instance.poll();
            if (scenario.endsWith("overflow") || scenario.endsWith("oversize")) {
                instance.poll();
                assertThat(calls.get()).isOne();
                assertThat(grants.lock(ref).jobState()).isEqualTo("failed");
                assertThat(grants.lock(ref).watermark()).isOne();
                var event=db.queryForObject("select payload from review_events where grant_ref=?",String.class,ref);
                assertThat(object(event)).containsEntry("type","failed");
                assertThat(event).contains(scenario.endsWith("overflow")?"event size":"observation limit");
                return;
            }
            var next=adaptiveChoice(receipt,1,"ADVANCE");
            if (selecting) {
                var sent=db.queryForObject("select payload from review_events where grant_ref=? and seq=1",String.class,ref);
                var overview=object((String)object(json(object(sent).get("data"))).get("text"));
                assertThat(overview).containsEntry("skillCatalog",ChatSkills.catalog(grants.lock(ref).plan().skills()
                        .stream().map(StudioSkill::card).toList()));
                assertThat(sent).doesNotContain("## Instructions","SK_LIB_CONTROLS");
                if (dynamic) {
                    assertThat(sent).contains("SK_LIB_ARCHITECTURE");
                    assertThat(grants.lock(ref).plan().skills()).hasSize(LIBRARY.size()-1);
                    db.update("update review_skill_studio set published=null where area='SK_LIB_ARCHITECTURE'");
                    assertThat(StudioCatalog.chatOffers(db,config)).hasSize(LIBRARY.size()-2);
                } else assertThat(sent).doesNotContain("SK_LIB_ARCHITECTURE");
                db.update("update review_skill_studio set published=concat(published,'altered after admission') where area='SK_LIB_SQL_QUERIES'");
                if (scenario.contains("-rejected-")) {
                    next.put("instruction","SKILLS=SK_LIB_CONTROLS; private text");
                    var forged = new HashMap<>(next);
                    forged.put("eventId","other");
                    assertThatThrownBy(()->commands.execute(ReviewTool.STEER,forged)).isInstanceOf(ResponseStatusException.class);
                    assertThat(grants.lock(ref).active()).isTrue();
                    var refusal=sourceTool("steer",next);
                    assertThat(refusal).containsEntry("status","rejected").containsEntry("commandId",next.get("commandId"))
                            .containsEntry("jobRevision",1).doesNotContainKeys("errors","isError");
                    var lookup=args("lookup");
                    lookup.put("lookupCommandId",next.get("commandId"));
                    var recovered=sourceTool("status",lookup);
                    assertThat(recovered).containsEntry("receipts",List.of(refusal)).containsEntry("jobState","failed");
                    assertThat(json(recovered)).contains("did not match").doesNotContain("private text");
                    assertThat(sourceTool("steer",next)).isEqualTo(refusal);
                    next.put("instruction","SKILLS=SK_LIB_SQL_QUERIES; inspect");
                    assertThatThrownBy(()->commands.execute(ReviewTool.STEER,next)).isInstanceOf(ResponseStatusException.class);
                    instance.poll();
                    assertThat(calls.get()).isOne();
                    assertThat(count("review_steers")).isZero();
                    assertThat(grants.lock(ref).watermark()).isEqualTo(2);
                    assertThat(grants.lock(ref).revision()).isOne();
                    String id=room.substring(room.lastIndexOf('/')+1);
                    doReturn(Map.of("success",true,"type","WORK_STATUS","workId","parent","conversationId",id,
                            "goal",Map.of("state","ACTIVE"))).when(runtime)
                            .exchange(endsWith("/work/parent"),isNull(),isNull(),anyString(),eq(200));
                    assertThat(ok(chat(room+"/work/parent",null))).containsEntry("reviewStopped",true);
                    return;
                }
                assertThat(grants.lock(ref).revision()).isOne();
                next.put("instruction",full?"SKILLS=SK_LIB_SQL_QUERIES; Inspect list reads."
                        :"SKILLS=SK_LIB_SQL_QUERIES, SK_LIB_PERFORMANCE;Inspect list reads.");
            }
            assertThatThrownBy(()->commands.execute(ReviewTool.STEER,adaptiveChoice(receipt,1,"FOLLOW_UP")))
                    .isInstanceOf(ResponseStatusException.class);
            if (scenario.endsWith("late")) {
                db.update("update review_grants set next_step=? where grant_ref=?",System.currentTimeMillis()-1,ref);
                assertThatThrownBy(()->commands.execute(ReviewTool.STEER,next)).isInstanceOf(ResponseStatusException.class);
                instance.poll();
                instance.poll();
                assertThat(calls.get()).isOne();
                assertThat(grants.lock(ref).jobState()).isEqualTo("failed");
                assertThat(grants.lock(ref).watermark()).isEqualTo(2);
                assertThat(grants.lock(ref).revision()).isOne();
                return;
            }
            var wrong=new HashMap<>(next);
            wrong.put("eventId","other");
            assertThatThrownBy(()->commands.execute(ReviewTool.STEER,wrong)).isInstanceOf(ResponseStatusException.class);
            var ack=commands.execute(ReviewTool.STEER,next);
            assertThat(commands.execute(ReviewTool.STEER,next)).isEqualTo(ack);
            instance.poll();
            var decision=adaptiveChoice(receipt,2,follow?"FOLLOW_UP":"FINISH");
            if (echo) decision.put("instruction","SKILLS=SK_LIB_SQL_QUERIES,SK_LIB_PERFORMANCE; Check another path.");
            if (selecting && follow) {
                var changed=new HashMap<>(decision);
                changed.put("instruction","SKILLS=SK_LIB_RELIABILITY; Change the method.");
                if (scenario.contains("-reselect-")) {
                    var rejection=sourceTool("steer",changed);
                    assertThat(rejection).containsEntry("jobRevision",2).containsEntry("status","rejected");
                    assertThat(sourceTool("steer",changed)).isEqualTo(rejection);
                    assertThat(grants.lock(ref).jobState()).isEqualTo("failed");
                    assertThat(count("review_steers")).isOne();
                    assertThat(calls.get()).isEqualTo(2);
                    return;
                }
                changed.put("eventId","not-current");
                assertThatThrownBy(()->commands.execute(ReviewTool.STEER,changed)).isInstanceOf(ResponseStatusException.class);
            }
            if (noAdditional) decision.put("resultRefs",List.of());
            if (scenario.equals("chat-private-relinked-discover")) {
                db.update("update review_github_links set link_id=? where owner_id=?",UUID.randomUUID(),owner.getId());
                assertThatThrownBy(() -> commands.execute(ReviewTool.STEER,decision)).hasMessageContaining("403");
                assertThat(grants.lock(ref).revision()).isEqualTo(2);
                assertThat(calls.get()).isEqualTo(2);
                var cancel = args("stop");
                cancel.put("reason","Link replaced");
                cancel.put("jobId",receipt.get("jobId"));
                assertThat(commands.execute(ReviewTool.CANCEL,cancel)).containsEntry("status","cancelled");
                return;
            }
            if (full) {
                var extra=adaptiveChoice(receipt,2,"FOLLOW_UP");
                extra.put("resultRefs",List.of());
                assertThatThrownBy(()->commands.execute(ReviewTool.STEER,extra)).isInstanceOf(ResponseStatusException.class);
            }
            if (follow) {
                var missing=new HashMap<>(decision);
                missing.remove("resultRefs");
                assertThatThrownBy(()->commands.execute(ReviewTool.STEER,missing)).isInstanceOf(ResponseStatusException.class);
                if (!discovery) {
                    missing.put("resultRefs",List.of());
                    assertThatThrownBy(()->commands.execute(ReviewTool.STEER,missing)).isInstanceOf(ResponseStatusException.class);
                }
            }
            var bad=new HashMap<>(decision);
            if (follow) bad.put("resultRefs",List.of(Map.of("ref","unknown","revision",1)));
            else bad.put("instruction","spend more");
            assertThatThrownBy(()->commands.execute(ReviewTool.STEER,bad)).isInstanceOf(ResponseStatusException.class);
            var applied=commands.execute(ReviewTool.STEER,decision);
            assertThat(commands.execute(ReviewTool.STEER,decision)).isEqualTo(applied);
            if (echo) {
                assertThat(applied).containsEntry("status","applied").containsEntry("jobRevision",3);
                var differentWire = new HashMap<>(decision);
                differentWire.put("instruction","Check another path.");
                assertThatThrownBy(() -> commands.execute(ReviewTool.STEER,differentWire)).hasMessageContaining("409");
            }
            instance.poll();
            assertThat(grants.lock(ref).jobState()).as(scenario).isEqualTo("completed");
            instance.reapSettled();
            instance.reapSettled();
            assertThat(checkout).doesNotExist();
            assertThat(tree).doesNotExist();
            assertThat(home).doesNotExist();
            assertThat(other).exists();
        }
        assertThat(calls.get()).isEqualTo(follow?3:2);
        var saved=grants.lock(ref);
        assertThat(grants.sourceComplete(saved)).isTrue();
        assertThat(saved.watermark()).isEqualTo(3);
        if (tracking) {
            assertThat(db.queryForObject("select sum(reserved_micros) from review_pilot_calls",Integer.class)).isZero();
            assertThat(db.queryForObject("select sum(input_tokens) from review_response_usage",Integer.class)).isEqualTo(1500);
            assertThat(db.queryForObject("select sum(uncached_quarter_micros) from review_response_usage",Long.class))
                    .isEqualTo(3L * (astra ? 500 * 32 + 50 * 160 : 500 * 3 + 50 * 18));
        }
        // Only the legacy one-shot tracking fixtures pre-fill the ordinary ledger.
        assertThat(db.queryForObject("select reserved_micros from review_pilot_budget",Integer.class))
                .isEqualTo(linked && tracking ? 0 : 900000);
        var status=commands.execute(ReviewTool.STATUS,args("read"));
        assertThat((List<?>)status.get("events")).isEmpty();
        assertThat((List<?>)status.get("eventBodies")).hasSize(3);
        if (!chat) {
            var terminal=output("final","final-1");
            terminal.putAll(Map.of("status","completed","coverage",saved.scope(),"gaps",List.of(),"proposals",List.of()));
            ok(signed(OUTPUT,terminal));
        }
        retained.receive();
        retained.receive();
        var records=db.queryForList("""
                select r.* from product_review_revisions r join product_review_runs p using(review_id)
                where p.grant_ref=? and not exists (select 1 from product_review_revisions newer
                    where newer.review_id=r.review_id and newer.result_ref=r.result_ref and newer.revision>r.revision)
                order by r.item_index
                """,ref);
        assertThat(records).hasSize(full?12:empty||noAdditional?3:discovery?4:1);
        var record=records.getFirst();
        var decisions=records.stream().map(row->new HashMap<String,Object>(Map.of(
                "ref",row.get("result_ref"),"revision",row.get("revision"),"eventId",row.get("event_id"),
                "eventSeq",row.get("event_seq"),"digest",row.get("event_digest"),
                "decision","inconclusive","reason","No query log is available."))).toList();
        var result=decisions.getFirst();
        assertThat(result.get("revision")).isEqualTo(follow&&!empty&&!noAdditional?2:1);
        var reopened=observations.saved(owner,saved.productId()).getFirst();
        var turn=(Map<?,?>)((List<?>)reopened.get("sourceUpdates")).getLast();
        if (selecting) {
            assertThat(turn.get("topic")).isEqualTo("SK_LIB_SQL_QUERIES");
            assertThat((List<?>)reopened.get("selectedSkills")).hasSize(full?1:2);
            assertThat(json(reopened.get("skills"))).doesNotContain("SK_LIB_RELIABILITY");
            assertThat(db.queryForList("select distinct delivered_method from review_pilot_calls where step>1",String.class))
                    .containsExactly(grants.selection(saved).pin());
        }
        assertThat((List<?>)turn.get("findings")).hasSize(records.size());
        if (sameSite) {
            var findings=(List<?>)turn.get("findings");
            assertThat(object(json(findings.getFirst()))).containsEntry("impact","[redacted]");
            assertThat(object(json(findings.getLast()))).containsEntry("title","Further finding")
                    .containsEntry("impact","[redacted]");
            assertThat(json(reopened)).doesNotContain("Bearer sample");
        }
        assertThat(((List<?>)turn.get("identities")).stream().distinct().count()).isEqualTo(records.size());
        assertThat(result.get("eventSeq")).isEqualTo(follow&&!noAdditional?3:2);
        var payload=Map.of("kind","reviewed-outcome.v1","outcomeRevision",1,"committedAt",Instant.now().toString(),
                "outcome","completed","terminalSequence",3,"results",decisions);
        var correlation=new HashMap<String,Object>(Map.of("runId","run","delegationId","delegation","jobId",saved.jobId()));
        if (chat) correlation.putAll(Map.of("assignmentId","assignment","parentGoalId","parent"));
        var scope=Map.ofEntries(Map.entry("tenant",config.getTenantId()),Map.entry("customer",config.getCustomerId()),
                Map.entry("deployment",config.getDeploymentId()),Map.entry("release",config.getReleaseId()),
                Map.entry("bindingId",config.getBindingId()),Map.entry("bindingRevision",config.getBindingRevision()),
                Map.entry("specialistId",config.getSpecialistId()),Map.entry("applicationSubject",config.getApplicationSubject()),
                Map.entry("reviewGrantRef",ref),Map.entry("snapshotRef",saved.snapshotRef()),Map.entry("route",chat?"chat":"direct"),
                Map.entry("decisionProfile",AdaptivePolicy.profile(config)),Map.entry("executionCutoff",saved.deadline()),
                Map.entry("consentExpiry",saved.expiresAt()),Map.entry("deliveryCutoff",saved.deadline()+60_000L));
        Map<String,Object> request=Map.of("scope",scope,"correlation",correlation,"payload",payload);
        if (chat && follow) {
            // The send was committed remotely but its response never reached the adapter.
            db.update("update product_review_admissions set parent_goal=null where review_id=?",record.get("review_id"));
            db.update("update engage_requests set reply=null where request_key='only-send'");
            db.update("update engage_conversations set pending_key='different',work_id=null where work_grant=?",ref);
            mvc.perform(signed(OUTPUT,request)).andExpect(status().isForbidden());
            db.update("update engage_conversations set pending_key='only-send' where work_grant=?",ref);
        }
        if (citations) {
            result.put("reason","Evidence at "+ReviewOutcomeInboxTest.PATH+" line 2.");
            mvc.perform(signed(OUTPUT,request)).andExpect(status().isBadRequest());
            for (int i=0;i<decisions.size();i++) {
                int line=noAdditional?i+1:List.of(81,2,3,11).get(i);
                decisions.get(i).put("reason","Evidence at "+ReviewOutcomeInboxTest.PATH+" line "+line+"; checked.");
            }
            result.put("revision",noAdditional?2:1);
            mvc.perform(signed(OUTPUT,request)).andExpect(status().isForbidden());
            result.put("revision",record.get("revision"));
        }
        result.put("digest","sha256:"+"0".repeat(64));
        mvc.perform(signed(OUTPUT,request)).andExpect(status().isForbidden());
        result.put("digest",record.get("event_digest"));
        var ack=ok(signed(OUTPUT,request));
        if (chat && follow) assertThat(ok(chat(CHAT+"/conversations",Map.of()))).containsEntry("workId","parent");
        assertThat(ack).containsEntry("bodyDigest","sha256:"+hash(json(request)));
        assertThat(ok(signed(OUTPUT,request))).isEqualTo(ack);
        // Opt-in synthetic fixtures only; no identity cookies, keys, credentials or real checkout data.
        String directory=System.getenv("PRODUS_ADAPTIVE_FIXTURES");
        if (directory!=null) {
            var fixture=Map.of("status",status,"expected",request,"receipt",ack);
            java.nio.file.Files.writeString(Path.of(directory).resolve(scenario+".json"),json(fixture),
                    java.nio.file.StandardOpenOption.CREATE_NEW);
        }
        result.put("decision","retain");
        mvc.perform(signed(OUTPUT,request)).andExpect(status().isConflict());
        assertThat(db.queryForObject("select count(*) from product_review_outcomes where review_id=?",
                Integer.class,record.get("review_id"))).isOne();
        if (chat) {
            var conversation=room.substring(room.lastIndexOf('/')+1);
            var complete=Map.of("state","COMPLETE","terminal",true,"reviewedByManager",true,
                    "answer","Reviewed result","assignments",List.of(Map.of("profile",config.getSpecialistId(),
                            "execution","EXTERNAL","state","COMPLETE")));
            doReturn(Map.of("success",true,"type","WORK_STATUS","conversationId",conversation,
                    "workId","parent","goal",complete)).when(runtime)
                    .exchange(endsWith("/work/parent"),isNull(),isNull(),anyString(),eq(200));
            inbox.reconcile();
            assertThat(db.queryForObject("select owner_target from review_grants where grant_ref=?",String.class,ref))
                    .isEqualTo("engage:claimed");
            when(delivery.post(any(),any())).thenReturn(new ReviewDelivery.Result("confirmed",false,0));
            for(int i=0;i<3;i++) outbox.deliverNext();
            inbox.reconcile();
            inbox.reconcile();
            verify(runtime,never()).exchange(endsWith("/work/parent"),isNull(),isNull(),anyString(),eq(200));
            assertThat(db.queryForObject("select owner_target from review_grants where grant_ref=?",String.class,ref))
                    .isEqualTo("engage:terminal");
            assertThat(db.queryForObject("select result from product_review_runs where grant_ref=?",String.class,ref))
                    .isEqualTo("complete");
            assertThat(ok(chat(room+"/work/parent",null))).containsEntry("goal",complete);
            assertThat(ok(chat(room+"/work/parent",null))).containsEntry("goal",complete);
            verify(runtime,times(1)).exchange(endsWith("/work/parent"),isNull(),isNull(),anyString(),eq(200));
            if (tracking) {
                int expected = noBudget || linked ? 2 : 1;
                assertThat(ReviewAllowance.capacity(db, owner.getId(), 1).micros()).isEqualTo(expected);
                assertThat(ReviewAllowance.note(db, owner.getId(), expected + 1)).contains("monthly allowance");
            }
        }
        var completeReport=observations.saved(owner,saved.productId()).getFirst();
        assertThat(completeReport).containsEntry("result","complete");
        assertThat(ReviewObservation.savedGroups(saved.productId(),completeReport)).hasSize(records.size());
    }

    private void approvedSource(Map<String,Object> request) throws Exception {
        ref = id(startReview(request), "ref");
        var saved = grants.lock(ref);
        grant = Map.of("snapshotRef", saved.snapshotRef());
        evidence = grants.verify(saved).ids().keySet().iterator().next();
    }

    @org.junit.jupiter.params.ParameterizedTest
    @org.junit.jupiter.params.provider.ValueSource(strings={"chat","direct","tampered"})
    void productEvidenceSurvivesWorkerCleanupWithoutBrowser(String scenario) throws Exception {
        boolean conversational = "chat".equals(scenario);
        UUID product=(UUID)approval.get("productId");
        if (conversational) {
            openChat();
            ok(chat(room+"/messages",Map.of("query",question,"specialistApprovalHandle",approveChat()))
                    .header("Idempotency-Key","retained"));
            ref=db.queryForObject("select grant_ref from review_grants where owner_target='engage'",String.class);
            grant=Map.of("snapshotRef",grants.lock(ref).snapshotRef());
            evidence=(String)((List<?>)ok(signed(AUTH,authorization())).get("evidenceScope")).getFirst();
        } else {
            var request=engineeringRequest(engineeringSource(700000,700000),List.of("SK_LIB_PERFORMANCE"));
            request.put("retainFindings",true);
            approvedSource(request);
        }
        var pin=grants.connectedSource(grants.lock(ref));
        var session=mock(CodexSession.class);
        when(session.ready()).thenReturn(true);
        when(provider.ready()).thenReturn(true);
        var thread=UUID.randomUUID();
        try(var ignored=mockConstruction(CodexReadiness.class,(reviewer, context)->{
            when(reviewer.ready()).thenReturn(true);
            when(reviewer.review(any(),any())).thenAnswer(invocation->{
                CodexReadiness.Task task=invocation.getArgument(0);
                var issue=ReviewSourceTest.issue();
                issue.put("path","api/Inbox.java");
                var findings=task.phase().equals("OVERVIEW") ? List.of() : List.of(issue);
                return Optional.of(new CodexReadiness.Result(thread,json(Map.of(
                        "revision",pin.revision(),"topic",task.phase(),"findings",findings)),500,50));
            });
        })) {
            var receipt=commands.execute(ReviewTool.START,start());
            var instance=privateWorker();
            ReflectionTestUtils.setField(instance,"connectedSession",session);
            instance.poll();
            var next=steer(receipt);
            next.put("instruction","Continue the approved scope");
            commands.execute(ReviewTool.STEER,next);
            instance.poll();
        }
        assertThat(observations.saved(owner,product).getFirst()).containsEntry("result","pending");
        if ("tampered".equals(scenario)) {
            db.update("update review_finding_handoff set observation_digest=? where grant_ref=?","f".repeat(64),ref);
            retained.receive();
            var rejected = observations.saved(owner,product).getFirst();
            assertThat(rejected).containsEntry("result","incomplete");
            assertThat(json(rejected)).doesNotContain("api/Inbox.java");
            assertThat(observations.groups(owner,product,(UUID)rejected.get("ref"))).isEmpty();
            return;
        }
        retained.receive();
        retained.receive();
        var record=observations.saved(owner,product).getFirst();
        var saved=(UUID)record.get("ref");
        assertThat(record).containsEntry("result","pending").containsEntry("origin",conversational?"chat":"review");
        assertThat(json(record)).contains("api/Inbox.java","Late limit").doesNotContain("jobId","manager_instruction","snapshotRef");
        assertThat(observations.groups(owner,product,saved)).isEmpty();
        if(conversational){
            assertThat(saved.toString()).isNotEqualTo(ref);
            doReturn(Map.of("success",true,"type","WORK_STATUS","workId","parent",
                    "goal",Map.of("state","COMPLETE","reviewedByManager",true,"terminal",true,"answer","Reviewed",
                    "assignments",List.of(Map.of("execution","EXTERNAL","profile","repository-review","state","COMPLETE"))),
                    "conversationId",room.substring(room.lastIndexOf('/')+1)))
                    .when(runtime).exchange(endsWith("/work/parent"),isNull(),isNull(),anyString(),eq(200));
            ok(chat(room+"/work/parent",null));
            assertThat(grants.lock(ref).outcome()).isNull();
        } else {
            var terminal=output("final","done");
            terminal.putAll(Map.of("status","completed","coverage",List.of(evidence),"gaps",List.of()));
            ok(signed(OUTPUT,terminal));
        }
        var before=observations.identity(owner,product,saved,1,0);
        assertThat(json(record)).contains(before);
        var row=db.queryForMap("select r.*,o.method_pin,o.findings from product_review_runs r join product_review_observations o using(review_id) where r.review_id=?",saved);
        var item=object(json(((List<?>)object((String)row.get("findings")).get("findings")).getFirst()));
        item.put("file",99);
        row.put("review_id",UUID.randomUUID());
        assertThat(ProductReviewFindings.identity(row,item)).isEqualTo(before);
        row.put("revision","another-commit");
        assertThat(ProductReviewFindings.identity(row,item)).isNotEqualTo(before);
        db.update("update review_grants set expires_at=0 where grant_ref=?",ref);
        outbox.purge();
        assertThat(observations.saved(owner,product)).hasSize(1);
        assertThat(observations.identity(owner,product,saved,1,0)).isEqualTo(before);
        assertThat(observations.saved(owner,UUID.randomUUID())).isEmpty();
        assertThat(observations.saved(User.builder().id(UUID.randomUUID()).role(User.UserRole.PRODUCT_OWNER).build(),product)).isEmpty();
        db.update("update scan_sources set authorization_status='REVOKED' where id=?",pin.sourceId());
        assertThat(observations.saved(owner,product)).isEmpty();
        assertThat(observations.groups(owner,product,saved)).isEmpty();
    }

    @Test
    void connectedReviewRequiresTheExactDisplayedReservationBeforeAdmission() throws Exception {
        var target = engineeringSource(2_100_000, 2_100_000);
        var request = engineeringRequest(target, List.of("SK_LIB_CONTROLS", "SK_LIB_DEVOPS"));
        assertThat(request.remove("approvedReservationMicros")).isEqualTo(300_000);
        config.setExtendedRepositoryReview(true);
        db.update("update review_pilot_budget set source_scope_hash=?", config.admissionScope(ReviewProperties.Mode.SOURCE));
        for (Object amount : Arrays.asList(null, 300_000, 900_001, 900_000.5, "900000")) {
            if (amount != null) request.put("approvedReservationMicros", amount);
            mvc.perform(as(owner, post(REVIEWS)).contentType("application/json").content(json(request)))
                    .andExpect(status().isPreconditionFailed());
        }
        assertThat(db.queryForObject("select count(*) from review_allowance_starts where owner_id=?",
                Integer.class, owner.getId())).isZero();
        assertThat(db.queryForObject("select count(*) from review_grants where owner_request_id=?",
                Integer.class, request.get("requestId"))).isZero();
        verify(runtime, never()).start(any());

        request.put("approvedReservationMicros", 900_000);
        var key = startReview(request).get("ref");
        assertThat(startReview(request)).containsEntry("ref", key);
        request.put("approvedReservationMicros", 300_000);
        mvc.perform(as(owner, post(REVIEWS)).contentType("application/json").content(json(request)))
                .andExpect(status().isConflict());
        request.remove("approvedReservationMicros");
        mvc.perform(as(owner, post(REVIEWS)).contentType("application/json").content(json(request)))
                .andExpect(status().isConflict());
        assertThat(db.queryForList("select worker_micros from review_allowance_starts where owner_id=?",
                Integer.class, owner.getId())).containsExactly(900_000);
        verify(runtime).start(any());
    }

    @Test
    void areaCapacityHonorsBothBudgetsAndMethodScopeWithoutExpandingNullSelections() throws Exception {
        var target = engineeringSource(500_000, 700_000);
        capacity(target, LIBRARY, 4);
        db.update("update review_pilot_budget set reserved_micros=300001");
        capacity(target, LIBRARY, 2);
        var three = engineeringRequest(target, List.of("SK_LIB_DEVOPS", "SK_LIB_CONTROLS", "SK_LIB_MAINTAINABILITY"));
        mvc.perform(as(owner, post(REVIEWS)).contentType("application/json").content(json(three)))
                .andExpect(status().isServiceUnavailable());
        db.update("update review_pilot_budget set reserved_micros=0");
        db.update("update review_allowances set daily_worker_micros=399999 where owner_id=?", owner.getId());
        mvc.perform(as(owner, post(REVIEWS)).contentType("application/json").content(json(three)))
                .andExpect(status().isTooManyRequests());
        db.update("update review_pilot_budget set source_scope_hash=?", "0".repeat(64));
        capacity(target, List.of(), 0);
        db.update("update review_pilot_budget set source_scope_hash=?", config.admissionScope(ReviewProperties.Mode.SOURCE));
        capacity(target, LIBRARY, 2);
        for (var areas : Arrays.asList(null, List.of("PERFORMANCE"), List.of("SK_LIB_DEVOPS", "CONTROLS")))
            mvc.perform(as(owner, post(REVIEWS)).contentType("application/json")
                    .content(json(engineeringRequest(target, areas)))).andExpect(status().isForbidden());
        assertThat(db.queryForObject("select count(*) from review_allowance_starts where owner_id=?", Integer.class,
                owner.getId())).isZero();
        verify(runtime, never()).start(any());
        var selection = List.of("SK_LIB_PERFORMANCE","SK_LIB_RELIABILITY");
        approvedSource(engineeringRequest(target, selection));
        var saved = grants.lock(ref);
        assertThat(saved.plan().areas()).isEqualTo(selection);
        assertThat(saved.methodDigest()).isEqualTo(hash(saved.skillSnapshot()));
        mvc.perform(signed(AUTH, authorization())).andExpect(status().isOk())
                .andExpect(jsonPath("$.specialistId").value("repository-review"))
                .andExpect(jsonPath("$.workerMethodMapDigest").doesNotExist());
        var wrong = authorization();
        wrong.put("specialistId", "different-profile");
        mvc.perform(signed(AUTH, wrong)).andExpect(status().isForbidden());
        assertThat(saved.sourceBudgetMicros()).isEqualTo(300_000);
        config.setExtendedRepositoryReview(true);
        assertThatThrownBy(() -> commands.execute(ReviewTool.START, start())).hasMessageContaining("403");
        config.setExtendedRepositoryReview(false);
        db.update("update review_grants set method_digest=? where grant_ref=?", "0".repeat(64), ref);
        assertThatThrownBy(() -> commands.execute(ReviewTool.START, start())).hasMessageContaining("403");
        mvc.perform(as(owner, get(REVIEWS + "/" + ref))).andExpect(status().isForbidden());
        verify(runtime, never()).status(any());
        assertThat(db.queryForObject("select reserved_micros from review_pilot_budget", Integer.class)).isZero();
    }

    @org.junit.jupiter.params.ParameterizedTest
    @org.junit.jupiter.params.provider.ValueSource(strings = {
            "PERFORMANCE,RELIABILITY,MAINTAINABILITY,DEVOPS,ARCHITECTURE,CONTROLS",
            "LIVE_FUNCTIONS,FEATURE_GAPS,API_CONTRACTS,CRITICAL_FLOW,DATA_INTEGRITY",
            "PAYMENTS,BUSINESS_RULES,DATA_INTEGRITY,INTEGRATIONS,TEST_GAPS,ERROR_RECOVERY",
            "AI_CODE_CLEANUP,OBSERVABILITY,ENV_CONFIG,AI_QUALITY,RESOURCE_COST,DEVOPS",
            "SQL_QUERIES,REQUEST_LATENCY,CODE_SIZE,FRONTEND_WEIGHT,DELIVERY_PIPELINE",
            "CONTROLS,ARCHITECTURE,DEVOPS,MAINTAINABILITY", "DEVOPS"})
    void eachApprovedTurnNeedsItsOwnCommandObservationAndMethodBeforeCompletion(String selection) throws Exception {
        var expected = ReviewRepositorySessionTest.selection(List.of(selection.split(",")));
        var areas = expected.areas();
        int turns = areas.size() + 1;
        config.setExtendedRepositoryReview(true);
        var digest = expected.selectionDigest();
        var target = engineeringSource(2_100_000, 2_100_000);
        capacity(target, LIBRARY, 6);
        var request = engineeringRequest(target, areas);
        approvedSource(request);
        assertThat(db.queryForObject("select worker_micros from review_allowance_starts where owner_id=?",
                Integer.class, owner.getId())).isEqualTo(300_000 * turns);
        var terminal = output("final", "done");
        terminal.putAll(Map.of("status", "completed", "coverage", List.of(evidence), "gaps", List.of()));
        var thread = UUID.randomUUID();
        var executed = new ArrayList<String>();
        var session = mock(CodexSession.class);
        when(session.ready()).thenReturn(true);
        when(provider.ready()).thenReturn(true);
        // Exercise the real claim, receipts, budget, events, database and API. Never dispatch to a CLI or provider.
        try (var reviewers = mockConstruction(CodexReadiness.class, (reviewer, context) -> {
            when(reviewer.ready()).thenReturn(true);
            when(reviewer.review(any(), any())).thenAnswer(invocation -> {
                CodexReadiness.Task task = invocation.getArgument(0);
                assertThat(task.thread()).isEqualTo(executed.isEmpty() ? null : thread);
                assertThat(task.previous().stream().map(CodexReadiness.Turn::phase)).containsExactlyElementsOf(executed);
                assertThat(task.methodDigest()).isEqualTo(digest);
                assertThat(task.phase()).isEqualTo(executed.isEmpty() ? "OVERVIEW" : areas.get(executed.size() - 1));
                executed.add(task.phase());
                var result = json(Map.of("revision", target.revision(), "topic", task.phase(), "findings", List.of()));
                return Optional.of(new CodexReadiness.Result(thread, result, 500, 50));
            });
        })) {
            var receipt = commands.execute(ReviewTool.START, start());
            for (int i = 0; i < turns; i++) {
                if (i > 0) {
                    var next = steer(receipt);
                    next.put("commandId", "step-" + i);
                    next.put("expectedJobRevision", i);
                    next.put("instruction", "private direction " + i);
                    var wrong = new HashMap<>(next);
                    wrong.put("instruction", areas.get(i - 1).equals("DEVOPS") ? "ARCHITECTURE" : "DEVOPS");
                    assertThatThrownBy(() -> commands.execute(ReviewTool.STEER, wrong)).hasMessageContaining("409");
                    receipt = commands.execute(ReviewTool.STEER, next);
                    assertThat(commands.execute(ReviewTool.STEER, next)).isEqualTo(receipt);
                    next.put("commandId", "late-" + i);
                    assertThat(commands.execute(ReviewTool.STEER, next)).containsEntry("status", "stale");
                }
                assertThat(receipt).containsEntry("jobRevision", i+1).containsEntry("status", i == 0 ? "accepted" : "applied");
                var instance = privateWorker();
                ReflectionTestUtils.setField(instance, "connectedSession", session);
                instance.poll();
                var status = commands.execute(ReviewTool.STATUS, args("read"));
                boolean last = i+1 == turns;
                assertThat(status).containsEntry("eventWatermark", i+1).containsEntry("jobRevision", i+1)
                        .containsEntry("jobState", last ? "completed" : "running")
                        .containsEntry("coverage", last ? List.of(evidence) : List.of());
                var events = (List<?>)status.get("events");
                var event = object(json(events.getLast()));
                assertThat(event).containsEntry("type", last ? "completed" : "observation");
                var data = (Map<?,?>)event.get("data");
                var update = object((String)data.get("text"));
                assertThat(update).containsEntry("remainingTopics", areas.subList(i, areas.size()));
                if (i == 0 && expected.focused()) {
                    assertThat((String)data.get("text")).startsWith("{\"coveragePhase\":\"ORIENTATION\",\"remainingTopics\":");
                    assertThat(data.get("decisionRequired")).isEqualTo(true);
                    assertThat(data.get("evidenceRefs")).isEqualTo(List.of(evidence));
                    assertThat(update).containsEntry("topic", "OVERVIEW").containsEntry("findings", List.of())
                            .containsEntry("coveragePhase", "ORIENTATION").containsEntry("findingsExpected", false)
                            .containsEntry("completedTopics", List.of()).containsEntry("nextOperation", "STEER");
                } else {
                    assertThat(update).doesNotContainKeys("coveragePhase", "findingsExpected", "completedTopics", "nextOperation");
                }
                assertThat(json(status)).doesNotContain("private direction");
                if (!last) mvc.perform(signed(OUTPUT, terminal)).andExpect(status().isConflict());
            }
            assertThat(reviewers.constructed()).hasSize(turns);
        }
        assertThat(executed).containsExactlyElementsOf(java.util.stream.Stream.concat(
                java.util.stream.Stream.of("OVERVIEW"), areas.stream()).toList());
        var pins = expected.skills().stream().map(s -> s.method().pin()).toList();
        db.update("update review_pilot_calls set delivered_method=null where step=2");
        assertThat(commands.execute(ReviewTool.STATUS, args("read"))).containsEntry("coverage", List.of())
                .containsEntry("jobState", "failed");
        mvc.perform(signed(OUTPUT, terminal)).andExpect(status().isConflict());
        db.update("update review_pilot_calls set delivered_method=? where step=2", pins.getFirst());
        mvc.perform(signed(OUTPUT, terminal)).andExpect(status().isAccepted());
        assertThat(startReview(request)).containsEntry("outcome", "completed").containsEntry("deliveredMethods", pins)
                .containsEntry("reviewAreas", areas);
        verify(runtime).start(any());
        assertThat(db.queryForObject("select reserved_micros from review_pilot_budget", Integer.class)).isEqualTo(turns * 300_000);
        assertThat(db.queryForObject("select sum(reserved_micros) from review_pilot_calls", Integer.class)).isEqualTo(turns * 300_000);
        db.update("update review_skill_studio set published=null");
        mvc.perform(as(owner, get(REVIEWS + "/" + ref))).andExpect(status().isOk())
                .andExpect(jsonPath("$.outcome").value("completed"))
                .andExpect(jsonPath("$.deliveredMethods").value(org.hamcrest.Matchers.equalTo(pins)));
        when(delivery.post(any(), any())).thenReturn(new ReviewDelivery.Result("stored",false,0));
        outbox.deliverNext();
        verify(delivery).post(any(), any());
        db.update("update review_grants set method_digest=? where grant_ref=?", "0".repeat(64), ref);
        outbox.deliverNext();
        verifyNoMoreInteractions(delivery);
        db.update("update review_grants set method_digest=?,expires_at=0 where grant_ref=?", digest, ref);
        outbox.purge();
        var archived = mvc.perform(as(owner, get(REVIEWS + "/" + ref))).andExpect(status().isOk())
                .andExpect(jsonPath("$.archived").value(true))
                .andExpect(jsonPath("$.deliveredMethods").value(org.hamcrest.Matchers.equalTo(pins)))
                .andExpect(jsonPath("$.reviewAreas").value(org.hamcrest.Matchers.equalTo(areas)))
                .andReturn().getResponse().getContentAsString();
        assertThat(archived).doesNotContain("private direction", "cli_thread", "manager_instruction");
        verify(provider, never()).nativeResponse(any(), anyInt());
    }

    private static String previousRepositoryDigest(ReviewRepository target) {
        return hash(json(List.of("repository-reliability-performance-v1",target.sourceId(),
                target.provider(),target.name(),target.branch(),target.revision(),4,60,12000,10000)));
    }

    private static final String STUDIO = "/api/admin/review-skills";

    private MockHttpServletRequestBuilder studio(User admin, String action, Map<String,?> data) {
        var role = new org.springframework.security.core.authority.SimpleGrantedAuthority("ROLE_ADMIN");
        return post(STUDIO + "/" + action).with(authentication(
                UsernamePasswordAuthenticationToken.authenticated(admin, null, List.of(role))))
                .contentType("application/json").content(json(data));
    }

    private User administrator() {
        return users.save(User.builder().role(User.UserRole.ADMIN).email(UUID.randomUUID()+"@example.invalid").build());
    }

    @Test
    void publishWithoutRestartPinsOnlySelectedSkillsAndKeepsRunningApprovals() throws Exception {
        var admin = administrator();
        var target = engineeringSource(900000,900000);
        var file = StudioSkillTest.FILE;
        var selected = List.of("SK_CACHE_POLICY","SK_LIB_RELIABILITY");
        var draft = new HashMap<String,Object>();
        draft.put("markdown",file);
        mvc.perform(as(owner,get(STUDIO))).andExpect(status().isForbidden());
        mvc.perform(as(owner,post(STUDIO+"/publish")).contentType("application/json").content(json(draft)))
                .andExpect(status().isForbidden());
        mvc.perform(studio(admin,"validate",draft)).andExpect(status().isOk())
                .andExpect(jsonPath("$.card.name").value("Cache efficiency"));
        mvc.perform(studio(admin,"test",draft)).andExpect(status().isOk())
                .andExpect(jsonPath("$.prompt").value(org.hamcrest.Matchers.containsString("Trace repeated fetches")));
        var token = mvc.perform(studio(admin,"draft",draft)).andExpect(status().isOk())
                .andReturn().getResponse().getContentAsByteArray();
        draft.put("token", ((Map<?,?>)((List<?>)object(token).get("entries")).getFirst()).get("token"));
        draft.put("area", selected.getFirst());
        config.setSkillStudioEnabled(true);
        db.update("update review_pilot_budget set studio_seen_at=source_last_seen");
        StudioLibrary.seed(db);
        var library = StudioCatalog.offers(db, config);
        assertThat(library).hasSize(26);
        assertThat(ReviewPackage.forCatalogue(library.stream().map(StudioSkill.Card::area).toList())).hasSize(10);
        var legacy = engineeringRequest(target, List.of("PERFORMANCE"));
        mvc.perform(as(owner,post(REVIEWS)).contentType("application/json").content(json(legacy)))
                .andExpect(status().isForbidden());
        var published = mvc.perform(studio(admin,"publish",draft)).andExpect(status().isOk())
                .andReturn().getResponse().getContentAsByteArray();
        mvc.perform(studio(admin,"publish",draft)).andExpect(status().isConflict());
        config.setSkillStudioEnabled(false);
        capacity(target, List.of(), 0);
        config.setSkillStudioEnabled(true);
        var body = mvc.perform(as(owner,get(REVIEWS).param("productId",approval.get("productId").toString())
                .param("repositoryId",target.sourceId().toString()))).andExpect(status().isOk())
                .andExpect(jsonPath("$.skills[0].digest").value(hash(file)))
                .andReturn().getResponse().getContentAsString();
        assertThat(body).doesNotContain("Trace repeated fetches");
        var request = engineeringRequest(target, selected);
        request.remove("approvedSkillDigests");
        mvc.perform(as(owner,post(REVIEWS)).contentType("application/json").content(json(request)))
                .andExpect(status().isPreconditionFailed());
        request.put("approvedSkillDigests", Map.of("SK_CACHE_POLICY",hash(file),
                "SK_LIB_RELIABILITY", StudioLibrary.convert(PhaseMethod.ALL.get(1)).card().digest()));
        approvedSource(request);
        var saved = grants.lock(ref);
        draft.put("token", ((Map<?,?>)((List<?>)object(published).get("entries")).getFirst()).get("token"));
        draft.put("markdown",file.replace("Trace repeated fetches","Use new wording"));
        var edited = mvc.perform(studio(admin,"publish",draft)).andExpect(status().isOk())
                .andReturn().getResponse().getContentAsByteArray();
        var stale = new HashMap<>(request);
        stale.put("requestId", UUID.randomUUID());
        mvc.perform(as(owner,post(REVIEWS)).contentType("application/json").content(json(stale)))
                .andExpect(status().isPreconditionFailed());
        draft.put("token", ((Map<?,?>)((List<?>)object(edited).get("entries")).getFirst()).get("token"));
        mvc.perform(studio(admin,"disable",draft)).andExpect(status().isOk());
        db.update("update review_skill_studio set published=null where area='SK_LIB_RELIABILITY'");
        StudioLibrary.seed(db);
        assertThat(StudioCatalog.offers(db,config)).hasSize(25);
        mvc.perform(as(owner,post(REVIEWS)).contentType("application/json").content(json(stale)))
                .andExpect(status().isPreconditionFailed());
        assertThat(startReview(request)).containsEntry("ref",ref);
        var active = grants.lock(ref);
        assertThat(active.plan().method(active.methodDigest(),"SK_CACHE_POLICY").instructions()).isEqualTo(file);
        assertThat(grants.verify(active).ref()).isEqualTo(saved.snapshotRef());
        db.update("update review_grants set skill_snapshot=? where grant_ref=?",
                active.skillSnapshot().replace("Trace repeated fetches","Changed while running"),ref);
        assertThatThrownBy(() -> grants.verify(grants.lock(ref))).isInstanceOf(ResponseStatusException.class);
        verify(runtime, times(1)).start(any());
    }

    @Test
    @org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable(named="PRODUS_TEST_CODEX_BIN",matches=".+")
    void studioMixedCli(@org.junit.jupiter.api.io.TempDir Path root) throws Exception {
        config.setConnectedRepositories(true);
        config.setSkillStudioEnabled(true);
        runRepository(RepositoryFixture.create(root,"orders"), Files.createDirectory(root.resolve("homes")),
                List.of("SK_CACHE_POLICY","SK_LIB_PERFORMANCE"), true);
    }

    private UUID runRepository(RepositoryFixture repo, Path homes, List<String> areas, boolean connected) throws Exception {
        int turns = areas == null ? 3 : areas.size() + 1;
        boolean focused = ReviewPlan.approved(areas, true).focused();
        var product = (UUID)approval.get("productId");
        config.setPilotId("repo");
        var target = connected ? connectFixture(product,"team/"+repo.name(),repo.revision(),
                as(owner,post(REVIEWS+"/repositories"))) : repo.target(db.queryForObject(
                "select id from scan_sources where product_profile_id=?",UUID.class,product));
        var source = target.sourceId();
        if (!connected) {
            config.setSourceOwnerId(owner.getId());
            config.setSourceProductId(product);
            config.setRepository(target);
        }
        int budget = focused ? turns * SourceReadiness.RESERVATION : 300_000;
        if (focused) db.update("update review_allowances set monthly_worker_micros=?,daily_worker_micros=? where owner_id=?",
                budget, budget, owner.getId());
        db.update("insert into review_pilot_budget(singleton,pilot_id,binding_id,ceiling_micros) values(1,'repo','pilot',?)", budget);
        when(provider.ready()).thenReturn(true);
        var calls = new java.util.concurrent.atomic.AtomicInteger();
        when(provider.nativeResponse(any(),anyInt())).thenAnswer(call -> {
            byte[] payload = call.getArgument(0);
            int index = calls.getAndIncrement();
            if (connected) {
                var current = (List<?>)object(payload).get("input");
                var rules = json(current.stream().filter(item -> item instanceof Map<?,?> part && "user".equals(part.get("role"))).toList().getLast());
                String phase = index < 3 ? "OVERVIEW" : areas.get(index / 3 - 1);
                assertThat(rules.contains("Trace repeated fetches")).isEqualTo(phase.equals("SK_CACHE_POLICY"));
                for (var method : PhaseMethod.ALL)
                    assertThat(rules.contains("id: LIB_" + method.phase()))
                            .isEqualTo(phase.equals(StudioLibrary.area(method.phase())));
            }
            if (focused) {
                if (index == 2) return RepositoryFixture.response(RepositoryFixture.finalMessage(List.of()));
                return repo.respond(payload, index % 3 + 1);
            }
            return repo.respond(payload,index+1);
        });
        var session = new CodexSession(Path.of(System.getenv("PRODUS_TEST_CODEX_BIN")),homes);
        var checkout = new RepositoryCheckout(target,homes,null,repo.path());
        Runnable poll = () -> {
            var worker = privateWorker();
            if (connected) {
                org.springframework.test.util.ReflectionTestUtils.setField(worker,"connectedSession",session);
                // Keep the real worker and CLI. Only replace the network checkout with the local Git fixture.
                try (var ignored = mockConstruction(RepositoryCheckout.class,
                        withSettings().defaultAnswer(org.mockito.AdditionalAnswers.delegatesTo(checkout)),
                        (mock,context) -> assertThat(context.arguments().getFirst()).isEqualTo(target))) {
                    worker.poll();
                }
                return;
            }
            org.springframework.test.util.ReflectionTestUtils.setField(worker,"codex",new CodexReadiness(config,session,provider,checkout));
            worker.poll();
        };
        poll.run();
        if (config.isSkillStudioEnabled()) {
            StudioLibrary.seed(db);
            mvc.perform(studio(administrator(),"publish",Map.of("markdown", StudioSkillTest.FILE)))
                    .andExpect(status().isOk()).andExpect(jsonPath("$.workerReady").value(true));
        }
        var options=get(REVIEWS).param("productId",product.toString());
        if (connected) options.param("repositoryId",source.toString());
        else {
            mvc.perform(as(owner,get(REVIEWS).param("productId",product.toString()))).andExpect(status().isForbidden());
            db.update("update scan_sources set provider_type='GITHUB',external_repository_full_name=? where id=?",target.name(),source);
        }
        mvc.perform(as(owner,options)).andExpect(status().isOk())
                .andExpect(jsonPath("$.source.repositoryId").value(target.source().repositoryId().toString()))
                .andExpect(jsonPath("$.source.files").isEmpty());
        var request = selection();
        request.remove("scanId");
        request.put("evidenceIds",List.of(target.source().repositoryId()));
        request.put("approvedCodexSnapshot",target.digest());
        request.put("approvedSourceRevision",target.revision());
        mvc.perform(as(owner,post(REVIEWS)).contentType("application/json").content(json(request))).andExpect(status().isForbidden());
        var obsolete = new HashMap<>(request);
        obsolete.put("approveRepositoryReview",true);
        mvc.perform(as(owner,post(REVIEWS)).contentType("application/json").content(json(obsolete))).andExpect(status().is4xxClientError());
        request.put("approveNativeCheckout",true);
        if (connected) request.put("approvedReservationMicros", turns * SourceReadiness.RESERVATION);
        var old = new HashMap<>(request);
        old.put("approvedCodexSnapshot",previousRepositoryDigest(target));
        mvc.perform(as(owner,post(REVIEWS)).contentType("application/json").content(json(old))).andExpect(status().isForbidden());
        if (areas != null) request.put("reviewAreas", areas);
        if (connected) selectPublished(request, areas);
        when(runtime.start(any())).thenAnswer(call -> {
            ReviewGrants.Grant saved = call.getArgument(0);
            ref = saved.grantRef();
            grant = Map.of("snapshotRef",saved.snapshotRef());
            return Map.of("runId","run","status","RUNNING","revision",1);
        });
        when(runtime.status("run")).thenReturn(Map.of("runId","run","status","RUNNING","revision",1));
        startReview(request);
        var scope = grants.verify(grants.lock(ref)).ids().keySet().stream().toList();
        var events = new ArrayList<Map<String,Object>>();
        when(delivery.post(any(),any())).thenAnswer(call -> {
            events.add(object((byte[])call.getArgument(1)));
            return new ReviewDelivery.Result(UUID.randomUUID().toString(),false,0);
        });
        UUID thread = null;
        try (var manager = new ReviewSourceTest.Manager(ref, grant.get("snapshotRef").toString(), scope)) {
            for (int i=0; i<turns; i++) {
                var cmd = manager.next(i,events,turns);
                if (i > 0 && areas != null) cmd.put("instruction","Examine the next approved area.");
                else if (i > 0 && !manager.connected()) cmd.put("instruction", repo.name().equals("orders")
                        ? "Continue with the next check. Focus on reliability of the order flow." : i == 1 ? "RELIABILITY" : "PERFORMANCE");
                var receipt = sourceTool(i == 0 ? "start" : "steer",cmd);
                assertThat(receipt).containsEntry("status",i == 0 ? "accepted" : "applied").containsEntry("jobRevision",i+1);
                assertThat(sourceTool(i == 0 ? "start" : "steer",cmd)).isEqualTo(receipt);
                assertThat(grants.managerTurn(grants.lock(ref),i+1).orElseThrow().instruction())
                        .isEqualTo(cmd.get("instruction"));
                manager.receipt(receipt);
                if (i == 0 && !manager.connected()) {
                    var early = manager.next(1,events);
                    early.put("commandId","early");
                    assertThat(sourceTool("steer",early)).containsEntry("status","rejected").containsEntry("jobRevision",1);
                }
                poll.run();
                outbox.deliverNext();
                assertThat(events).hasSize(i+1);
                assertThat(events.getLast()).containsEntry("type",i == turns-1 ? "completed" : "observation").containsEntry("sequence",i+1);
                var data = object(json(events.getLast().get("data")));
                assertThat(data).containsEntry("evidenceRefs", scope);
                var update = object((String)data.get("text"));
                assertThat(update).containsEntry("lastReceipt",Map.of("jobRevision",i+1,"status",receipt.get("status")));
                if (i == turns-1 && turns > 3) assertThat(update).containsKey("earlierEngineeringFindings");
                else assertThat(update).doesNotContainKey("earlierEngineeringFindings");
                if (areas != null) assertThat(update).containsEntry("topic",i == 0 ? "OVERVIEW" : areas.get(i-1))
                        .containsEntry("remainingTopics",areas.subList(i,areas.size()));
                else if (i > 0 && !manager.connected()) assertThat(update).containsEntry("topic",
                        (i == 1) == repo.name().equals("orders") ? "PERFORMANCE" : "RELIABILITY");
                if (i == 1 && !manager.connected() && areas == null) {
                    var duplicate = manager.next(2,events);
                    duplicate.put("commandId","repeat");
                    duplicate.put("instruction",update.get("topic"));
                    assertThat(sourceTool("steer",duplicate)).containsEntry("status","already_applied")
                            .containsEntry("jobRevision",2);
                }
                if (i == turns-1) assertThat(grants.lock(ref).jobState()).isEqualTo("completed");
                assertDecision(events.getLast(), i < turns-1 ? (String)cmd.get("commandId") : null);
                assertThat(json(events)).doesNotContain("export const","data.readAll","never-send","Focus on reliability of the order flow.");
                var actual = db.queryForObject("select cli_thread from review_grants where grant_ref=?",UUID.class,ref);
                if (thread != null) assertThat(actual).isEqualTo(thread);
                thread = actual;
                assertThat(thread).isNotNull();
                assertThat(calls.get()).isEqualTo(3*(i+1));
                var report=mvc.perform(as(owner,get(REVIEWS+"/"+ref))).andExpect(status().isOk())
                        .andExpect(jsonPath("$.sourceUpdates.length()").value(i+1))
                        .andExpect(jsonPath("$.sourceUpdates[0].eligibleFiles").doesNotExist())
                        .andExpect(jsonPath("$.sourceUpdates[0].reviewedLines").doesNotExist());
                if (focused && i == 0) report.andExpect(jsonPath("$.sourceUpdates[0].findings").isEmpty());
                else {
                    var path = "$.sourceUpdates[" + (focused ? i : 0) + "].findings[0]";
                    report.andExpect(jsonPath(path + ".path").value("b.ts"))
                          .andExpect(jsonPath(path + ".line").value(2));
                }
                if (connected) {
                    var frozen = grants.lock(ref).plan();
                    var pins = frozen.skills().subList(0, i).stream().map(s -> s.method().pin()).toList();
                    report.andExpect(jsonPath("$.selectionDigest").value(hash(frozen.snapshot())))
                            .andExpect(jsonPath("$.deliveredMethods").value(org.hamcrest.Matchers.equalTo(pins)));
                } else report.andExpect(jsonPath("$.deliveredMethods").doesNotExist());
            }
            poll.run();
            outbox.deliverNext();
            assertThat(events).hasSize(turns);
            var reopened = mvc.perform(as(owner,get(REVIEWS+"/"+ref))).andExpect(status().isOk());
            for (int step=focused ? 1 : 0; step<(focused ? turns : 2); step++) {
                var data = object(json(events.get(step).get("data")));
                var findings = (List<?>)object((String)data.get("text")).get("findings");
                var stored = (Map<?,?>)findings.getFirst();
                for (String field : List.of("impact","reason","recommendation","verify")) {
                    String expected = (String)ReviewSourceTest.issue().get(field);
                    assertThat(stored.get(field)).isEqualTo(expected);
                    reopened.andExpect(jsonPath("$.sourceUpdates["+step+"].findings[0]."+field).value(expected));
                }
            }
            var args = manager.next(turns,events,turns);
            if (!manager.connected()) args.put("fromSequence",turns+1);
            var status = sourceTool("status",args);
            assertThat(status).containsEntry("eventWatermark",turns).containsEntry("coverage",scope)
                    .containsEntry("jobState","completed").containsEntry("jobRevision",turns);
            if (!manager.connected()) assertThat(status).containsEntry("events",List.of());
            manager.receipt(status);
            if (manager.connected()) {
                for (var item : manager.timeline())
                    mvc.perform(signed(OUTPUT,object(json(item)))).andExpect(status().isAccepted());
            } else {
                var result = output("final","done");
                result.putAll(Map.of("status","completed","coverage",scope,"gaps",List.of()));
                mvc.perform(signed(OUTPUT,result)).andExpect(status().isAccepted());
            }
            mvc.perform(as(owner,get(REVIEWS+"/"+ref))).andExpect(status().isOk())
                    .andExpect(jsonPath("$.outcome").value("completed"))
                    .andExpect(jsonPath("$.sourceUpdates.length()").value(turns));
            assertThat(db.queryForList("select input_tokens from review_pilot_calls order by step",Integer.class))
                    .containsExactlyElementsOf(Collections.nCopies(turns,3300));
        }
        db.update("update scan_sources set authorization_status='REVOKED' where id=?",source);
        mvc.perform(as(owner,get(REVIEWS+"/"+ref))).andExpect(status().isForbidden());
        return thread;
    }

    private String reviewBearer(User user) {
        user.setSupabaseId(UUID.randomUUID().toString());
        users.save(user);
        var claims = json(Map.of("iss", IDENTITY + "/auth/v1", "sub", user.getSupabaseId(), "email", user.getEmail()));
        return "Bearer eyJhbGciOiJIUzI1NiJ9." + Base64.getUrlEncoder().withoutPadding()
                .encodeToString(claims.getBytes(UTF_8)) + ".Zml4dHVyZQ";
    }

    // Only replace the outbound identity check. Spring still parses each bearer and resolves the local user.
    private static AutoCloseable localIdentities(SupabaseJwtAuthenticationFilter filter, Set<String> accepted)
            throws Exception {
        var transport = mock(HttpClient.class);
        var valid = mock(HttpResponse.class);
        var denied = mock(HttpResponse.class);
        when(valid.statusCode()).thenReturn(200);
        when(denied.statusCode()).thenReturn(401);
        when(transport.send(any(), any())).thenAnswer(call -> {
            HttpRequest check = call.getArgument(0);
            assertThat(check.method()).isEqualTo("GET");
            assertThat(check.uri().toString()).isEqualTo(IDENTITY + "/auth/v1/user");
            assertThat(check.headers().firstValue("apikey")).contains("fixture");
            return accepted.contains(check.headers().firstValue("Authorization").orElse("")) ? valid : denied;
        });
        var original = ReflectionTestUtils.getField(filter, "authClient");
        ReflectionTestUtils.setField(filter, "authClient", transport);
        return () -> ReflectionTestUtils.setField(filter, "authClient", original);
    }

    private MockHttpServletRequestBuilder reviewPost(String bearer, Map<String,Object> request) {
        return post(REVIEWS).header("Authorization", bearer).contentType("application/json").content(json(request));
    }

    @Test
    @org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable(named="PRODUS_STAGING_SESSION", matches=".+")
    @org.junit.jupiter.api.condition.DisabledIfEnvironmentVariable(named="PRODUS_TEST_FRAMEWORK_CP", matches=".*")
    void stagingNativeOwnerJourney(@Autowired SupabaseJwtAuthenticationFilter filter,
                                   @org.junit.jupiter.api.io.TempDir Path scratch) throws Exception {
        var other = users.save(User.builder().role(User.UserRole.PRODUCT_OWNER)
                .email(UUID.randomUUID() + "@example.invalid").build());
        var bearer = reviewBearer(owner);
        var outsider = reviewBearer(other);
        try (var identities = localIdentities(filter, Set.of(bearer, outsider));
             var session = new StagingReviewSession(scratch)) {
            var revision = session.hello();
            for (var identity : Map.of(bearer, owner, outsider, other).entrySet()) {
                mvc.perform(get("/api/users/me").header("Authorization", identity.getKey()))
                        .andExpect(status().isOk())
                        .andExpect(jsonPath("$.id").value(identity.getValue().getId().toString()));
            }
            config.setPilotId("public");
            config.setConnectedRepositories(true);
            publishLibrary();
            var product = (UUID)approval.get("productId");
            var target = connectFixture(product, "team/orders", revision,
                    post(REVIEWS + "/repositories").header("Authorization", bearer));
            assertThat(target).isEqualTo(new ReviewRepository(target.sourceId(), "GITHUB", "team/orders", "main", revision));
            allowOneReview(other.getId());
            db.update("insert into review_pilot_budget(singleton,pilot_id,binding_id,ceiling_micros) values(1,'public','pilot',300000)");
            when(provider.ready()).thenReturn(true);
            var pilot = privateWorker();
            ReflectionTestUtils.setField(pilot, "connectedSession", session.connectedSession());
            stagingIdlePoll(pilot);

            var options = get(REVIEWS).header("Authorization", bearer).param("productId", product.toString())
                    .param("repositoryId", target.sourceId().toString());
            mvc.perform(options).andExpect(status().isOk()).andExpect(jsonPath("$.sourceAvailable").value(true))
                    .andExpect(jsonPath("$.source.repositoryId").value(target.source().repositoryId().toString()))
                    .andExpect(jsonPath("$.codexSnapshot").value(target.digest()));
            var request = selection();
            request.remove("scanId");
            request.put("evidenceIds", List.of(target.source().repositoryId()));
            selectPublished(request, ReviewPlan.ORIGINAL.stream().map(StudioLibrary::area).toList());
            request.put("approvedSourceRevision", revision);
            request.put("approvedCodexSnapshot", target.digest());
            mvc.perform(reviewPost(bearer, request)).andExpect(status().isForbidden());
            request.put("approveNativeCheckout", true);
            request.put("approvedReservationMicros", 300_000);
            mvc.perform(reviewPost(outsider, request)).andExpect(status().isForbidden());
            verify(runtime, never()).start(any());

            when(runtime.start(any())).thenReturn(Map.of("runId", "run", "status", "RUNNING", "revision", 1));
            var started = object(mvc.perform(reviewPost(bearer, request)).andExpect(status().isAccepted())
                    .andExpect(jsonPath("$.started").value(true)).andReturn().getResponse().getContentAsByteArray());
            ref = id(started, "ref");
            grant = Map.of("snapshotRef", grants.lock(ref).snapshotRef());
            mvc.perform(get(REVIEWS + "/" + ref).header("Authorization", outsider)).andExpect(status().isForbidden());
            var authorized = object(mvc.perform(signed(AUTH, authorization())).andExpect(status().isOk())
                    .andExpect(jsonPath("$.authorized").value(true))
                    .andExpect(jsonPath("$.specialistId").value("repository-review"))
                    .andReturn().getResponse().getContentAsByteArray());
            var scope = refs(json(authorized.get("evidenceScope")));
            var events = new ArrayList<Map<String,Object>>();
            var updates = stagingTurns(session, pilot, target, scope, events);
            var summary = session.summary(events);
            var result = output("final", "done");
            result.putAll(Map.of("status", "completed", "coverage", scope, "gaps", List.of(), "summary", summary));
            mvc.perform(signed(OUTPUT, result)).andExpect(status().isAccepted())
                    .andExpect(jsonPath("$.disposition").value("stored"));
            var report = stagingReport(bearer, ref);
            assertThat(report).containsEntry("outcome", "completed").containsEntry("sourceUpdates", updates)
                    .containsEntry("reviewAreas", request.get("reviewAreas")).containsEntry("codexSnapshot", target.digest())
                    .containsEntry("deliveredMethods", grants.lock(ref).plan().skills().stream()
                            .map(s -> s.method().pin()).toList())
                    .containsEntry("timeline", List.of(Map.of("cursor", "done", "type", "final", "status", "completed",
                            "coverage", scope, "gaps", List.of(), "summary", summary)));

            mvc.perform(signed(OUTPUT, result)).andExpect(status().isAccepted())
                    .andExpect(jsonPath("$.disposition").value("duplicate"));
            var replay = mvc.perform(reviewPost(bearer, request)).andExpect(status().isAccepted())
                    .andReturn().getResponse().getContentAsByteArray();
            assertThat(object(replay)).isEqualTo(report);
            stagingIdlePoll(pilot);
            outbox.deliverNext();
            assertThat(events).hasSize(3);
            assertThat(count("review_pilot_calls")).isEqualTo(3);
            verify(runtime).start(any());
            verify(runtime, never()).status(any());
            assertThat(db.queryForObject("select reserved_micros from review_pilot_budget", Integer.class))
                    .isEqualTo(3 * SourceReadiness.RESERVATION);
            record Debit(UUID ownerId, UUID requestId, int micros) {}
            assertThat(db.query("select owner_id,request_id,worker_micros from review_allowance_starts where owner_id in (?,?)",
                    (rs, row) -> new Debit(rs.getObject(1, UUID.class), rs.getObject(2, UUID.class), rs.getInt(3)),
                    owner.getId(), other.getId()))
                    .containsExactly(new Debit(owner.getId(), (UUID)request.get("requestId"), 3 * SourceReadiness.RESERVATION));

            var recent = object(mvc.perform(options).andExpect(status().isOk())
                    .andExpect(jsonPath("$.recent[0].ref").value(ref)).andExpect(jsonPath("$.recent[0].outcome").value("completed"))
                    .andReturn().getResponse().getContentAsByteArray());
            var saved = (Map<?,?>)((List<?>)recent.get("recent")).getFirst();
            var reopened = stagingReport(bearer, (String)saved.get("ref"));
            assertThat(reopened).isEqualTo(report);
            mvc.perform(get(REVIEWS + "/" + ref).header("Authorization", outsider)).andExpect(status().isForbidden());
            session.report(report, reopened);
        }
    }

    private Map<String,Object> stagingReport(String bearer, String key) throws Exception {
        return object(mvc.perform(get(REVIEWS + "/" + key).header("Authorization", bearer)).andExpect(status().isOk())
                .andReturn().getResponse().getContentAsByteArray());
    }

    private List<Map<String,Object>> stagingTurns(StagingReviewSession session, PilotReviewWorker pilot,
            ReviewRepository target, List<String> scope, List<Map<String,Object>> events) throws Exception {
        when(delivery.post(any(), any())).thenAnswer(call -> {
            String id = call.getArgument(0);
            byte[] body = call.getArgument(1);
            var headers = signatures.signEvent(body);
            assertThat(headers.get(ReviewSignatures.SIGNATURE)).isEqualTo(ReviewSignatures.sign(WORKER, "POST",
                    config.eventUri().getRawPath(), headers.get(ReviewSignatures.TIMESTAMP),
                    headers.get(ReviewSignatures.NONCE), body));
            var event = object(body);
            assertThat(event).containsEntry("eventId", id).containsEntry("reviewGrantRef", ref)
                    .containsEntry("snapshotRef", grant.get("snapshotRef"));
            events.add(event);
            return ReviewDelivery.receipt(id, Map.of("eventId", id, "receiptId", UUID.randomUUID().toString(),
                    "disposition", "stored", "contiguousThrough", events.size()));
        });
        var phases = List.of("OVERVIEW", "SK_LIB_PERFORMANCE", "SK_LIB_RELIABILITY");
        var receipts = new ArrayList<Map<String,Object>>();
        var history = new ArrayList<CodexReadiness.Turn>();
        UUID thread = null;
        try (var manager = new ReviewSourceTest.Manager(ref, (String)grant.get("snapshotRef"), scope)) {
            for (int i = 0; i < phases.size(); i++) {
                var phase = phases.get(i);
                var instruction = session.brief(phase);
                // A real manager brief can outlast the admission heartbeat.
                if (i == 0) stagingIdlePoll(pilot);
                var cmd = manager.next(i, events);
                cmd.put("instruction", instruction);
                String action = i == 0 ? "start" : "steer";
                var receipt = sourceTool(action, cmd);
                assertThat(receipt).containsEntry("status", i == 0 ? "accepted" : "applied")
                        .containsEntry("jobRevision", i + 1).containsEntry("commandId", cmd.get("commandId"));
                assertThat(sourceTool(action, cmd)).isEqualTo(receipt);
                receipts.add(receipt);
                manager.receipt(receipt);

                var job = UUID.fromString(id(receipt, "jobId"));
                var files = List.of(target.source().repositoryId());
                var expected = new CodexReadiness.Task(job, thread, phase, List.copyOf(history), files, files,
                        instruction, grants.lock(ref).plan(), grants.lock(ref).methodDigest(),null,null,
                        config.isFindingValidationEnabled());
                var result = stagingPoll(session, pilot, target, expected);
                if (thread != null) assertThat(result.thread()).isEqualTo(thread);
                thread = result.thread();
                assertThat(db.queryForObject("select cli_thread from review_grants where grant_ref=?", UUID.class, ref))
                        .isEqualTo(thread);
                history.add(new CodexReadiness.Turn(phase, result.finding(), instruction));
                var update = object(result.finding());
                assertThat(update).containsEntry("topic", phase).containsEntry("revision", target.revision());
                assertThat(update.get("findings")).isInstanceOf(List.class);
                outbox.deliverNext();
                assertThat(events).hasSize(i + 1);
                var event = events.getLast();
                boolean last = i == phases.size() - 1;
                assertThat(event).containsEntry("sequence", i + 1).containsEntry("jobId", job.toString())
                        .containsEntry("type", last ? "completed" : "observation");
                assertDecision(event, last ? null : id(cmd, "commandId"));
                var data = object(json(event.get("data")));
                assertThat(data).containsEntry("evidenceRefs", scope);
                update.put("lastReceipt", Map.of("jobRevision", i + 1, "status", receipt.get("status")));
                update.put("remainingTopics", phases.subList(i + 1, phases.size()));
                assertThat(object((String)data.get("text"))).isEqualTo(update);
            }
            var status = sourceTool("status", manager.next(phases.size(), events));
            assertThat(status).containsEntry("jobState", "completed").containsEntry("jobRevision", phases.size())
                    .containsEntry("coverage", scope).containsEntry("eventWatermark", phases.size())
                    .containsEntry("receipts", receipts).containsEntry("events", events);
            manager.receipt(status);
        }
        assertThat(db.queryForObject("""
                select count(*) from review_events where grant_ref=? and delivery='stored'
                    and receipt_id is not null and attempts=1
                """, Integer.class, ref)).isEqualTo(phases.size());
        return history.stream().map(turn -> object(turn.finding())).toList();
    }

    private void stagingIdlePoll(PilotReviewWorker pilot) {
        try (var idle = mockConstruction(CodexReadiness.class)) {
            pilot.poll();
            assertThat(idle.constructed()).isEmpty();
        }
    }

    private CodexReadiness.Result stagingPoll(StagingReviewSession session, PilotReviewWorker pilot,
            ReviewRepository target, CodexReadiness.Task expected) {
        var results = new ArrayList<CodexReadiness.Result>();
        try (var reviewers = mockConstruction(CodexReadiness.class, (reviewer, context) -> {
            assertThat(context.arguments().getFirst()).isEqualTo(target);
            when(reviewer.ready()).thenAnswer(call -> session.ready());
            when(reviewer.review(any(), any())).thenAnswer(call -> {
                assertThat(results).isEmpty();
                CodexReadiness.Task actual = call.getArgument(0);
                assertThat(actual).isEqualTo(expected);
                var result = session.review(actual, target.sourceId(), call.getArgument(1));
                results.add(result);
                return Optional.of(result);
            });
        })) {
            pilot.poll();
            assertThat(reviewers.constructed()).hasSize(1);
        }
        assertThat(results).hasSize(1);
        var result = results.getFirst();
        assertThat(db.queryForObject("""
                select count(*) from review_pilot_calls where job_id=? and step=? and state='received'
                    and finding=? and input_tokens=? and output_tokens=?
                """, Integer.class, expected.job().toString(), expected.previous().size() + 1,
                result.finding(), result.inputTokens(), result.outputTokens())).isOne();
        return result;
    }

    @Test
    void authenticatedNativeCheckoutRejectsOldApprovalsAndOtherOwnersAndDebitsOnce(
            @Autowired SupabaseJwtAuthenticationFilter filter) throws Exception {
        var other = users.save(User.builder().role(User.UserRole.PRODUCT_OWNER)
                .email(UUID.randomUUID() + "@example.invalid").build());
        var ownerToken = reviewBearer(owner);
        var otherToken = reviewBearer(other);
        try (var ignored = localIdentities(filter, Set.of(ownerToken, otherToken))) {
            for (var identity : Map.of(ownerToken, owner, otherToken, other).entrySet()) {
                mvc.perform(get("/api/users/me").header("Authorization", identity.getKey()))
                        .andExpect(status().isOk())
                        .andExpect(jsonPath("$.id").value(identity.getValue().getId().toString()))
                        .andExpect(jsonPath("$.role").value("PRODUCT_OWNER"));
            }
            config.setPilotId("public");
            config.setConnectedRepositories(true);
            var product = (UUID)approval.get("productId");
            var target = connectFixture(product, "team/orders", "7".repeat(40),
                    post(REVIEWS + "/repositories").header("Authorization", ownerToken));
            allowOneReview(other.getId());
            db.update("""
                    insert into review_pilot_budget(singleton,pilot_id,binding_id,ceiling_micros,source_scope_hash,source_last_seen)
                    values(1,'public','pilot',300000,?,?)
                    """,config.admissionScope(ReviewProperties.Mode.SOURCE),System.currentTimeMillis());
            publishLibrary();
            var repository = target.source().repositoryId();
            var snapshot = hash(json(List.of("repository-native-checkout-v2", repository,
                    target.provider(), target.name(), target.branch(), target.revision())));
            mvc.perform(get(REVIEWS).header("Authorization", ownerToken).param("productId", product.toString())
                            .param("repositoryId", target.sourceId().toString()))
                    .andExpect(status().isOk()).andExpect(jsonPath("$.sourceAvailable").value(true))
                    .andExpect(jsonPath("$.source.repositoryId").value(repository.toString()))
                    .andExpect(jsonPath("$.codexSnapshot").value(snapshot));

            var request = selection();
            var requestId = (UUID)request.get("requestId");
            request.remove("scanId");
            request.put("evidenceIds", List.of(repository));
            selectPublished(request, List.of("SK_LIB_PERFORMANCE", "SK_LIB_RELIABILITY"));
            request.put("approvedSourceRevision", target.revision());
            request.put("approvedCodexSnapshot", snapshot);
            mvc.perform(reviewPost(ownerToken, request)).andExpect(status().isForbidden());
            request.put("approveRepositoryReview", true);
            mvc.perform(reviewPost(ownerToken, request))
                    .andExpect(result -> assertThat(result.getResponse().getStatus()).isIn(400, 403));
            request.remove("approveRepositoryReview");
            request.put("approveNativeCheckout", true);
            request.put("approvedReservationMicros", 300_000);
            request.put("approvedCodexSnapshot", previousRepositoryDigest(target));
            mvc.perform(reviewPost(ownerToken, request)).andExpect(status().isForbidden());
            request.put("approvedCodexSnapshot", snapshot);
            mvc.perform(reviewPost(ownerToken + "AA", request)).andExpect(status().isForbidden());
            mvc.perform(reviewPost(otherToken, request)).andExpect(status().isForbidden());
            verify(runtime, never()).start(any());
            assertThat(db.queryForObject("select count(*) from review_grants where owner_request_id=?",
                    Integer.class, requestId)).isZero();
            assertThat(db.queryForObject("select count(*) from review_allowance_starts where owner_id in (?,?)",
                    Integer.class, owner.getId(), other.getId())).isZero();

            var summary = Map.<String,Object>of("runId", "run", "status", "RUNNING", "revision", 1);
            when(runtime.start(any())).thenReturn(summary);
            when(runtime.status("run")).thenReturn(summary);
            var report = object(mvc.perform(reviewPost(ownerToken, request)).andExpect(status().isAccepted())
                    .andExpect(jsonPath("$.started").value(true)).andExpect(jsonPath("$.codexSnapshot").value(snapshot))
                    .andReturn().getResponse().getContentAsByteArray());
            String key = (String)report.get("ref");
            assertThat(report).containsEntry("reviewAreas", request.get("reviewAreas"));
            mvc.perform(get(REVIEWS + "/" + key).header("Authorization", otherToken)).andExpect(status().isForbidden());
            mvc.perform(reviewPost(otherToken, request)).andExpect(status().isForbidden());
            verify(runtime, never()).status(any());
            mvc.perform(reviewPost(ownerToken, request)).andExpect(status().isAccepted())
                    .andExpect(jsonPath("$.ref").value(key)).andExpect(jsonPath("$.started").value(true));

            // A valid, unexpired snapshot still cannot use an archive-only target for grant replay or control.
            when(runtime.previousArchiveTarget()).thenReturn("test-target");
            when(runtime.target()).thenReturn("new-target");
            mvc.perform(reviewPost(ownerToken, request)).andExpect(status().isForbidden());
            mvc.perform(get(REVIEWS + "/" + key).header("Authorization", ownerToken)).andExpect(status().isForbidden());
            mvc.perform(post(REVIEWS + "/" + key + "/recover").header("Authorization", ownerToken))
                    .andExpect(status().isForbidden());
            verify(runtime).start(argThat(g -> g.ownerId().equals(owner.getId()) && g.productId().equals(product)
                    && g.grantRef().equals(key) && g.source()));
            verify(runtime).status("run");
            verify(runtime, atLeastOnce()).target();
            verify(runtime).previousArchiveTarget();
            verify(runtime).nativeArchiveTarget();
            verifyNoMoreInteractions(runtime);
            record Debit(UUID ownerId, UUID requestId, int micros) {}
            assertThat(db.query("""
                    select owner_id,request_id,worker_micros from review_allowance_starts where owner_id in (?,?)
                    """, (rs, row) -> new Debit(rs.getObject(1, UUID.class), rs.getObject(2, UUID.class), rs.getInt(3)),
                    owner.getId(), other.getId()))
                    .containsExactly(new Debit(owner.getId(), requestId, 3 * SourceReadiness.RESERVATION));
        }
    }

    @Test
    void connectedReviewRequiresExactOwnerCommitAndAllowanceAndRevalidatesRevocation() throws Exception {
        config.setPilotId("public");
        config.setOwnerEvidenceEnabled(true);
        config.setConnectedRepositories(true);
        var product = (UUID)approval.get("productId");
        var other = users.save(User.builder().role(User.UserRole.PRODUCT_OWNER)
                .email(UUID.randomUUID()+"@example.invalid").build());
        var branch = "release/review";
        var revision = "7".repeat(40);
        var connect = json(Map.of("productId",product,"url","https://github.com/example/review",
                "branch",branch,"authorized",true));
        var path = REVIEWS + "/repositories";
        mvc.perform(as(other,post(path)).contentType("application/json").content(connect))
                .andExpect(status().isForbidden());
        verifyNoInteractions(github);
        when(github.resolve(any())).thenReturn(new ConnectedGitHub.Head("example/review",branch,revision));
        var response = mvc.perform(as(owner,post(path)).contentType("application/json").content(connect))
                .andExpect(status().is2xxSuccessful()).andReturn().getResponse().getContentAsByteArray();
        UUID source = UUID.fromString((String)object(response).get("id"));
        var target = ConnectedRepositories.require(db,owner.getId(),product,source);
        assertThat(target.revision()).isEqualTo(revision);
        db.update("""
                insert into review_pilot_budget(singleton,pilot_id,binding_id,ceiling_micros,source_scope_hash,source_last_seen)
                values(1,'public','pilot',300000,?,?)
                """,config.admissionScope(ReviewProperties.Mode.SOURCE),System.currentTimeMillis());
        publishLibrary();
        var options = get(REVIEWS).param("productId",product.toString()).param("repositoryId",source.toString());
        mvc.perform(as(owner,options)).andExpect(status().isOk())
                .andExpect(jsonPath("$.sourceAvailable").value(false));
        var now = java.time.LocalDate.now(java.time.ZoneOffset.UTC).withDayOfMonth(1);
        db.update("""
                insert into review_allowances(owner_id,month_start,valid_from_utc,expires_at_utc,
                    monthly_starts,daily_starts,monthly_worker_micros,daily_worker_micros,approval_ref)
                values(?,?,?,?,1,1,300000,300000,'fixture')
                """,owner.getId(),now,now.atStartOfDay(),now.plusMonths(1).atStartOfDay());
        mvc.perform(as(owner,get(REVIEWS).param("productId",product.toString()).param("repositoryId",source.toString())))
                .andExpect(status().isOk()).andExpect(jsonPath("$.sourceAvailable").value(true))
                .andExpect(jsonPath("$.codexSnapshot").value(target.digest()))
                .andExpect(jsonPath("$.source.repositoryId").value(target.source().repositoryId().toString()));
        var request = selection();
        request.remove("scanId");
        request.put("evidenceIds",List.of(target.source().repositoryId()));
        request.put("approvedCodexSnapshot",target.digest());
        request.put("approveNativeCheckout",true);
        request.put("approvedSourceRevision","8".repeat(40));
        mvc.perform(as(owner,post(REVIEWS)).contentType("application/json").content(json(request)))
                .andExpect(status().isForbidden());
        request.put("approvedSourceRevision",revision);
        mvc.perform(as(other,post(REVIEWS)).contentType("application/json").content(json(request)))
                .andExpect(status().isForbidden());
        for (var invalid : List.of(List.of(), List.of("SECURITY"), List.of("PERFORMANCE", "PERFORMANCE"))) {
            request.put("reviewAreas",invalid);
            mvc.perform(as(owner,post(REVIEWS)).contentType("application/json").content(json(request)))
                    .andExpect(status().isBadRequest());
        }
        db.update("update review_pilot_budget set ceiling_micros=200000");
        mvc.perform(as(owner,get(REVIEWS).param("productId",product.toString()).param("repositoryId",source.toString())))
                .andExpect(status().isOk()).andExpect(jsonPath("$.maxReviewAreas").value(1));
        selectPublished(request, List.of("SK_LIB_RELIABILITY"));
        request.put("approvedReservationMicros",200_000);
        when(runtime.start(any())).thenReturn(Map.of("runId","run","status","RUNNING","revision",1));
        when(runtime.status("run")).thenReturn(Map.of("runId","run","status","RUNNING","revision",1));
        var report = startReview(request);
        var key = (String)report.get("ref");
        assertThat(startReview(request)).containsEntry("ref",key);
        assertThat(report).containsEntry("reviewAreas", List.of("SK_LIB_RELIABILITY"));
        selectPublished(request, List.of("SK_LIB_PERFORMANCE"));
        mvc.perform(as(owner,post(REVIEWS)).contentType("application/json").content(json(request)))
                .andExpect(status().isConflict());
        verify(runtime,times(1)).start(any());
        assertThat(db.queryForObject("select count(*) from review_allowance_starts where owner_id=?",
                Integer.class,owner.getId())).isOne();
        db.update("update scan_sources set authorization_status='REVOKED' where id=?",source);
        mvc.perform(as(owner,get(REVIEWS+"/"+key))).andExpect(status().isForbidden());
    }

    private Map<String,Object> sourceTool(String action, Map<String,Object> args) throws Exception {
        var params = Map.of("name","produs.review."+action,"arguments",args);
        var body = json(Map.of("jsonrpc","2.0","id","source","method","tools/call","params",params));
        var response = mvc.perform(post("/mcp").header("X-MCP-API-KEY", MCP).contentType("application/json").content(body))
                .andExpect(status().isOk()).andExpect(jsonPath("$.result.structuredContent.jobId").isString())
                .andReturn().getResponse().getContentAsByteArray();
        return object(json(((Map<?,?>)object(response).get("result")).get("structuredContent")));
    }

    private int count(String table) {
        return db.queryForObject("select count(*) from " + table, Integer.class);
    }

    private Map<String, Object> base() {
        return new HashMap<>(Map.of("version", 1, "reviewGrantRef", ref, "snapshotRef", grant.get("snapshotRef")));
    }

    private Map<String, Object> authorization() {
        var body = base();
        body.put("version", 2);
        body.put("specialistId", "repository-review");
        body.put("bindingId", "pilot");
        body.put("applicationSubject", "produs-backend");
        return body;
    }

    private Map<String, Object> args(String commandId) {
        var body = base();
        body.putAll(Map.of("runId", "run", "delegationId", "delegation", "commandId", commandId, "deadline", deadline));
        return body;
    }

    private Map<String, Object> start() {
        var args = args("start");
        args.put("instruction", "opaque");
        args.put("evidenceScope", List.of(evidence));
        return args;
    }

    private Map<String, Object> steer(Map<String, Object> receipt) {
        var args = args("steer");
        args.putAll(Map.of("jobId", receipt.get("jobId"), "expectedJobRevision", 1,
                "instruction", "opaque", "evidenceRefs", List.of(evidence)));
        return args;
    }

    private Map<String, Object> output(String type, String cursor) {
        var output = base();
        output.putAll(Map.of("runId", "run", "cursor", cursor, "type", type));
        return output;
    }

    private Map<String, Object> proposal(int revision, String status) {
        var output = output("proposal", "c" + revision);
        output.putAll(Map.of("proposalId", "p", "revision", revision, "status", status, "summary", "test",
                "evidenceRefs", List.of(evidence)));
        return output;
    }

    private MockHttpServletRequestBuilder as(User actor, MockHttpServletRequestBuilder builder) {
        return builder.with(authentication(UsernamePasswordAuthenticationToken.authenticated(actor, null, List.of())));
    }

    private MockHttpServletRequestBuilder signed(String path, Map<String, Object> body) {
        return signed(path, body, RUNTIME, Instant.now());
    }

    private MockHttpServletRequestBuilder signed(String path, Map<String, Object> value, String secret, Instant instant) {
        String nonce = UUID.randomUUID().toString();
        String timestamp = Long.toString(instant.getEpochSecond());
        byte[] bytes = json(value).getBytes(UTF_8);
        return post(path).contentType("application/json").content(bytes).header(ReviewSignatures.KEY, "runtime")
                .header(ReviewSignatures.TIMESTAMP, timestamp).header(ReviewSignatures.NONCE, nonce)
                .header(ReviewSignatures.SIGNATURE, ReviewSignatures.sign(secret, "POST", path, timestamp, nonce, bytes));
    }
}
