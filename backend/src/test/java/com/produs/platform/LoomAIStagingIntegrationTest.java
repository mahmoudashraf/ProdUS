package com.produs.platform;

import com.produs.entity.User;
import com.produs.catalog.CatalogTemplateDefinition;
import com.produs.catalog.CatalogTemplateDefinitionRepository;
import com.produs.catalog.PackageTemplate;
import com.produs.catalog.PackageTemplateModule;
import com.produs.catalog.PackageTemplateModuleRepository;
import com.produs.catalog.PackageTemplateRepository;
import com.produs.catalog.ServiceCategory;
import com.produs.catalog.ServiceCategoryRepository;
import com.produs.catalog.ServiceModule;
import com.produs.catalog.ServiceModuleRepository;
import com.produs.experts.ExpertProfile;
import com.produs.experts.ExpertProfileRepository;
import com.produs.packages.PackageInstance;
import com.produs.packages.PackageInstanceRepository;
import com.produs.product.ProductProfile;
import com.produs.product.ProductProfileRepository;
import com.produs.repository.UserRepository;
import com.produs.service.S3Service;
import com.produs.teams.Team;
import com.produs.teams.TeamRepository;
import com.produs.workspace.ProjectWorkspace;
import com.produs.workspace.ProjectWorkspaceRepository;
import com.produs.workspace.WorkspaceParticipant;
import com.produs.workspace.WorkspaceParticipantRepository;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.test.annotation.DirtiesContext;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.RequestPostProcessor;
import org.springframework.test.web.servlet.MvcResult;

import java.io.IOException;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.Base64;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicInteger;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.empty;
import static org.hamcrest.Matchers.hasItems;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.doNothing;
import static org.mockito.Mockito.when;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.authentication;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@DirtiesContext(classMode = DirtiesContext.ClassMode.AFTER_CLASS)
class LoomAIStagingIntegrationTest {

    private static HttpServer server;
    private static final AtomicInteger conversationAccessDeniedAttempts = new AtomicInteger();
    private static final ObjectMapper HTTP_OBJECT_MAPPER = new ObjectMapper();

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @Autowired
    private UserRepository userRepository;

    @Autowired
    private ProductProfileRepository productRepository;

    @Autowired
    private PackageInstanceRepository packageRepository;

    @Autowired
    private ServiceCategoryRepository categoryRepository;

    @Autowired
    private ServiceModuleRepository moduleRepository;

    @Autowired
    private PackageTemplateRepository packageTemplateRepository;

    @Autowired
    private PackageTemplateModuleRepository packageTemplateModuleRepository;

    @Autowired
    private CatalogTemplateDefinitionRepository templateDefinitionRepository;

    @Autowired
    private TeamRepository teamRepository;

    @Autowired
    private ExpertProfileRepository expertProfileRepository;

    @Autowired
    private ProjectWorkspaceRepository workspaceRepository;

    @Autowired
    private WorkspaceParticipantRepository participantRepository;

    @MockBean
    private S3Service s3Service;

    @BeforeEach
    void mockObjectStorage() {
        when(s3Service.generateFileKey(anyString(), anyString()))
                .thenAnswer(invocation -> invocation.getArgument(0, String.class) + "/" + UUID.randomUUID() + ".txt");
        when(s3Service.uploadFile(anyString(), any(byte[].class), anyString()))
                .thenAnswer(invocation -> "https://storage.produs.test/produs/" + invocation.getArgument(0, String.class));
        when(s3Service.generatePresignedDownloadUrl(anyString()))
                .thenAnswer(invocation -> "https://storage.produs.test/signed/" + invocation.getArgument(0, String.class));
        doNothing().when(s3Service).deleteFile(anyString());
    }

    @DynamicPropertySource
    static void loomAIProperties(DynamicPropertyRegistry registry) throws IOException {
        ensureServer();
        registry.add("loomai.enabled", () -> "true");
        registry.add("loomai.environment", () -> "staging");
        registry.add("loomai.integration-mode", () -> "BACKEND_MEDIATED_PRIVATE_RUNTIME");
        registry.add("loomai.auth-mode", () -> "PRIVATE_RUNTIME_ASSERTION");
        registry.add("loomai.runtime-api-key", () -> "test-runtime-api-key");
        registry.add("loomai.assertion-issuer", () -> "produs-staging-backend");
        registry.add("loomai.assertion-audience", () -> "produs-staging");
        registry.add("loomai.assertion-deployment-id", () -> "dep-7706fafb");
        registry.add("loomai.assertion-signing-secret", () -> "test-loomai-private-runtime-secret-32");
        registry.add("loomai.safe-knowledge-export-token", () -> "test-safe-knowledge-export-token");
        registry.add("loomai.timeout-ms", () -> "1000");
        registry.add("loomai.base-url", () -> "http://127.0.0.1:" + server.getAddress().getPort());
        registry.add("loomai.assignment-url", () -> "http://127.0.0.1:" + server.getAddress().getPort()
                + "/api/public/consumers/produs-staging/runtime-assignment");
        registry.add("loomai.assignment-api-key", () -> "test-platform-assignment-key");
    }

    @AfterAll
    static void stopServer() {
        if (server != null) {
            server.stop(0);
        }
    }

    @Test
    void stagingLoomAIEndpointsAreCalledAndUnavailableProviderFallsBack() throws Exception {
        User owner = saveUser("loom-staging-owner@produs.test", User.UserRole.PRODUCT_OWNER);
        User admin = saveUser("loom-staging-admin@produs.test", User.UserRole.ADMIN);
        ProductProfile product = saveProduct(owner);
        ServiceModule serviceModule = saveCatalogRecord();
        saveSafeKnowledgeTemplateRecords(serviceModule);

        mockMvc.perform(get("/api/ai/loomai/status").with(auth(admin)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.enabled").value(true))
                .andExpect(jsonPath("$.configured").value(true))
                .andExpect(jsonPath("$.environment").value("staging"))
                .andExpect(jsonPath("$.authContextConfigured").value(true));

        mockMvc.perform(get("/api/ai/loomai/auth-context").with(auth(admin)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.provider").value("LOOMAI"))
                .andExpect(jsonPath("$.success").value(true))
                .andExpect(jsonPath("$.authContext.subjectType").value("END_USER"))
                .andExpect(jsonPath("$.authContext.deploymentId").value("dep-7706fafb"));

        mockMvc.perform(post("/api/ai/assistant/session")
                        .with(auth(owner))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"context":{"pageType":"owner-product-workspace","productId":"%s"}}
                                """.formatted(product.getId())))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.provider").value("PRODUS_SESSION"))
                .andExpect(jsonPath("$.mode").value("LOCAL"));

        mockMvc.perform(post("/api/ai/assistant/query")
                        .with(auth(owner))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "conversationId": "loom-session-123",
                                  "query": "Summarize scanner readiness",
                                  "context": {"pageType":"scanner-evidence","productId":"%s"}
                                }
                                """.formatted(product.getId())))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.provider").value("LOOMAI"))
                .andExpect(jsonPath("$.success").value(true))
                .andExpect(jsonPath("$.type").value("INFORMATION_PROVIDED"))
                .andExpect(jsonPath("$.safeSummary").value(containsString("Use scanner evidence")))
                .andExpect(jsonPath("$.conversationId").value("loom-session-123"))
                .andExpect(jsonPath("$.answer").value(containsString("Use scanner evidence")))
                .andExpect(jsonPath("$.providerRequestId").value("loom-staging-request"));

        mockMvc.perform(post("/api/ai/assistant/query-once")
                        .with(auth(owner))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "conversationId": "loom-page-helper-123",
                                  "query": "Summarize package readiness without chat history",
                                  "context": {"pageType":"owner-package-builder","productId":"%s"}
                                }
                                """.formatted(product.getId())))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.provider").value("LOOMAI"))
                .andExpect(jsonPath("$.success").value(true))
                .andExpect(jsonPath("$.answer").value(containsString("Use scanner evidence")));

        User teamLead = saveUser("loom-staging-team-lead@produs.test", User.UserRole.TEAM_MANAGER);
        PackageInstance packageInstance = savePackage(owner, product);
        ProjectWorkspace workspace = saveWorkspace(owner, packageInstance, teamLead);
        mockMvc.perform(post("/api/ai/assistant/query-once")
                        .with(auth(teamLead))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "conversationId": "loom-team-workspace-helper-123",
                                  "query": "Summarize delivery evidence from the team workspace",
                                  "context": {
                                    "pageType":"active-workspace",
                                    "productId":"%s",
                                    "packageId":"%s",
                                    "workspaceId":"%s"
                                  }
                                }
                                """.formatted(product.getId(), packageInstance.getId(), workspace.getId())))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.provider").value("LOOMAI"))
                .andExpect(jsonPath("$.success").value(true))
                .andExpect(jsonPath("$.answer").value(containsString("Use scanner evidence")));

        conversationAccessDeniedAttempts.set(0);
        mockMvc.perform(post("/api/ai/assistant/query")
                        .with(auth(owner))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "conversationId": "loom-session-123",
                                  "query": "force access denied once",
                                  "context": {"pageType":"scanner-evidence","productId":"%s"}
                                }
                                """.formatted(product.getId())))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.provider").value("LOOMAI"))
                .andExpect(jsonPath("$.success").value(true))
                .andExpect(jsonPath("$.answer").value(containsString("Use scanner evidence")));

        mockMvc.perform(post("/api/ai/assistant/query")
                        .with(auth(owner))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "conversationId": "loom-session-123",
                                  "query": "force fallback",
                                  "context": {"pageType":"scanner-evidence","productId":"%s"}
                                }
                                """.formatted(product.getId())))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.provider").value("PRODUS_FALLBACK"))
                .andExpect(jsonPath("$.fallbackReason").value("LOOMAI_UNAVAILABLE"));

        mockMvc.perform(post("/api/ai/assistant/suggestions")
                        .with(auth(owner))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "content": "Suggest scanner readiness questions",
                                  "conversationId": "loom-session-123",
                                  "maxSuggestions": 4,
                                  "context": {"pageType":"scanner-evidence","productId":"%s"}
                                }
                                """.formatted(product.getId())))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.provider").value("LOOMAI"))
                .andExpect(jsonPath("$.success").value(true))
                .andExpect(jsonPath("$.suggestions[0]").value("Prioritize critical scanner findings"));

        mockMvc.perform(post("/api/ai/assistant/suggestions")
                        .with(auth(owner))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "content": "empty suggestions please",
                                  "conversationId": "loom-session-123",
                                  "maxSuggestions": 4,
                                  "context": {"pageType":"scanner-evidence","productId":"%s"}
                                }
                                """.formatted(product.getId())))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.provider").value("LOOMAI"))
                .andExpect(jsonPath("$.success").value(false))
                .andExpect(jsonPath("$.suggestions", empty()))
                .andExpect(jsonPath("$.fallbackReason").value("LOOMAI_EMPTY_SUGGESTIONS"));

        mockMvc.perform(post("/api/ai/loomai/knowledge-sync").with(auth(admin)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("SYNCED"))
                .andExpect(jsonPath("$.providerRequestId").value("loom-data-sync-request"))
                .andExpect(jsonPath("$.totalOperations").value(2))
                .andExpect(jsonPath("$.succeededOperations").value(2))
                .andExpect(jsonPath("$.failedOperations").value(0));

        saveTeamAndSoloExpertProfiles();

        mockMvc.perform(get("/api/ai/loomai/knowledge-export").param("limit", "1"))
                .andExpect(status().isUnauthorized());

        mockMvc.perform(get("/api/ai/loomai/knowledge-export")
                        .param("limit", "1")
                        .header("Authorization", "Bearer wrong-token"))
                .andExpect(status().isUnauthorized());

        MvcResult firstExport = mockMvc.perform(get("/api/ai/loomai/knowledge-export")
                        .param("limit", "1")
                        .header("Authorization", "Bearer test-safe-knowledge-export-token"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.records[0].id").value(containsString("service-category:")))
                .andExpect(jsonPath("$.records[0].vectorSpace").value("service-category"))
                .andExpect(jsonPath("$.records[0].deleted").value(false))
                .andExpect(jsonPath("$.records[0].metadata.sourceRecordVersion").exists())
                .andExpect(jsonPath("$.hasMore").value(true))
                .andExpect(jsonPath("$.records.length()").value(1))
                .andExpect(jsonPath("$.exportVersion").value("produs-safe-knowledge-v1"))
                .andReturn();

        var first = objectMapper.readTree(firstExport.getResponse().getContentAsByteArray());
        MvcResult remainder = mockMvc.perform(get("/api/ai/loomai/knowledge-export")
                        .param("cursor", first.path("nextCursor").asText())
                        .param("limit", "250")
                        .header("Authorization", "Bearer test-safe-knowledge-export-token"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.hasMore").value(false))
                .andReturn();

        MvcResult fullExport = mockMvc.perform(get("/api/ai/loomai/knowledge-export")
                        .param("limit", "250")
                        .header("Authorization", "Bearer test-safe-knowledge-export-token"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.hasMore").value(false))
                .andExpect(jsonPath("$.records[*].vectorSpace", hasItems(
                        "service-category",
                        "service-module",
                        "package-template",
                        "milestone-template",
                        "acceptance-criteria-template",
                        "evidence-template",
                        "scanner-tool-description",
                        "case-pattern"
                )))
                .andReturn();
        var rest = objectMapper.readTree(remainder.getResponse().getContentAsByteArray());
        var full = objectMapper.readTree(fullExport.getResponse().getContentAsByteArray());
        var ids = full.path("records").findValuesAsText("id");
        var pagedIds = first.path("records").findValuesAsText("id");
        pagedIds.addAll(rest.path("records").findValuesAsText("id"));
        assertThat(pagedIds).doesNotHaveDuplicates().containsExactlyElementsOf(ids);
        for (var page : List.of(first, rest, full)) {
            assertThat(page.path("totalEstimate").asInt()).isEqualTo(full.path("records").size());
        }
        assertThat(full.path("records").findValuesAsText("vectorSpace"))
                .doesNotContain("team-profile", "solo-expert-profile");
        assertThat(full.toString()).doesNotContain("Northstar LoomAI Team", "Priya LoomAI");
    }

    @Test
    void productAiAnalysisUsesCompletionOrientedIntakeContract() throws Exception {
        User owner = saveUser("loom-intake-owner@produs.test", User.UserRole.PRODUCT_OWNER);
        saveCatalogRecord();

        MockMultipartFile brief = new MockMultipartFile(
                "files",
                "project-overview.md",
                "text/markdown",
                """
                        # Inventory Launch Desk

                        A prototype product for owners who need launch-readiness, API security, and scanner-backed
                        production evidence before onboarding external customers.
                        """.getBytes(StandardCharsets.UTF_8)
        );

        mockMvc.perform(multipart("/api/products/ai-assisted/analyze")
                        .file(brief)
                        .param("ownerMessage", "Inventory Launch Desk needs production readiness analysis and service recommendations.")
                        .param("productName", "Inventory Launch Desk")
                        .param("businessStage", "PROTOTYPE")
                        .param("techStack", "Spring Boot, PostgreSQL, Next.js")
                        .param("repositoryUrl", "https://github.com/example/inventory-launch-desk")
                        .param("aiSharedFileIndexes", "0")
                        .with(auth(owner)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.aiApplied").value(true))
                .andExpect(jsonPath("$.assistant.success").value(true))
                .andExpect(jsonPath("$.assistant.type").value("INFORMATION_PROVIDED"))
                .andExpect(jsonPath("$.assistant.fallbackReason").doesNotExist())
                .andExpect(jsonPath("$.analysis.productName").value("Inventory Launch Desk"))
                .andExpect(jsonPath("$.analysis.techStack").value("Spring Boot, PostgreSQL, Next.js"))
                .andExpect(jsonPath("$.analysis.recommendedServiceModules[0].moduleCode").value("security.api_review"))
                .andExpect(jsonPath("$.analysis.documentUsage[0].status").value("USED"))
                .andExpect(jsonPath("$.analysis.documentUsage[0].accessMethod").value("TEMPORARY_URL"));
    }

    private static void ensureServer() throws IOException {
        if (server != null) {
            return;
        }
        server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.createContext("/api/public/consumers/produs-staging/runtime-assignment", exchange -> {
            if (!"test-platform-assignment-key".equals(exchange.getRequestHeaders().getFirst("X-PLATFORM-API-KEY"))) {
                respond(exchange, 401, "{\"error\":\"assignment key required\"}");
                return;
            }
            int port = server.getAddress().getPort();
            respond(exchange, 200, """
                    {
                      "consumerId": "produs-staging",
                      "deploymentId": "dep-7706fafb",
                      "runtimeBaseUrl": "http://127.0.0.1:%d",
                      "runtimeAuthMode": "PRIVATE_RUNTIME_SIGNED_ASSERTION",
                      "preferredIntegrationMode": "BACKEND_MEDIATED_PRIVATE_RUNTIME",
                      "privateRuntimeIssuer": "produs-staging-backend",
                      "privateRuntimeAudience": "produs-staging",
                      "externalIntegrationReady": true,
                      "assignmentRevision": "test-assignment-revision",
                      "cacheTtlSeconds": 60,
                      "endpoints": {
                        "chatQueryUrl": "http://127.0.0.1:%d/api/chat/me/query",
                        "queryOnceUrl": "http://127.0.0.1:%d/api/chat/me/query-once",
                        "suggestionsUrl": "http://127.0.0.1:%d/api/chat/me/suggestions",
                        "authContextUrl": "http://127.0.0.1:%d/api/chat/me/auth-context"
                      }
                    }
                    """.formatted(port, port, port, port, port));
        });
        server.createContext("/api/public/chat/session", exchange -> respond(exchange, 200, "{\"sessionId\":\"loom-session-123\"}"));
        server.createContext("/api/chat/me/auth-context", exchange -> {
            if (!privateRuntimeAuthorized(exchange)) {
                respond(exchange, 401, "{\"error\":\"unauthorized\"}");
                return;
            }
            respond(exchange, 200, """
                    {
                      "subjectId": "loom-staging-admin@produs.test",
                      "subjectType": "END_USER",
                      "authMode": "PRIVATE_RUNTIME_BACKEND_MEDIATED",
                      "callerType": "TRUSTED_BACKEND",
                      "sessionId": "produs-admin-auth-context-smoke",
                      "deploymentId": "dep-7706fafb",
                      "issuer": "produs-staging-backend",
                      "grantedScopes": ["chat:query", "chat:suggestions", "chat:conversations"]
                    }
                    """);
        });
        server.createContext("/api/chat/me/query-once", exchange -> handleRuntimeQuery(exchange, false));
        server.createContext("/api/chat/me/query", exchange -> {
            handleRuntimeQuery(exchange, true);
        });
        server.createContext("/api/chat/me/suggestions", exchange -> {
            if (!privateRuntimeAuthorized(exchange)) {
                respond(exchange, 401, "{\"error\":\"unauthorized\"}");
                return;
            }
            String requestBody = new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8);
            if (!requestBody.contains("\"content\"") || !requestBody.contains("\"maxSuggestions\"")
                    || requestBody.contains("\"conversationId\"") || requestBody.contains("\"context\"")) {
                respond(exchange, 400, "{\"error\":\"content and maxSuggestions are required; conversationId and context are not accepted\"}");
                return;
            }
            if (requestBody.contains("empty suggestions")) {
                respond(exchange, 200, """
                        {
                          "success": true,
                          "suggestions": [],
                          "metadata": {"requestId": "loom-empty-suggestions-request"}
                        }
                        """);
                return;
            }
            respond(exchange, 200, """
                    {
                      "success": true,
                      "suggestions": ["Prioritize critical scanner findings", "Export evidence for owner review"],
                      "metadata": {"requestId": "loom-suggestions-request"}
                    }
                    """);
        });
        server.createContext("/api/ai/data-sync/batch", exchange -> {
            if (!privateRuntimeAuthorized(exchange)) {
                respond(exchange, 401, "{\"error\":\"unauthorized\"}");
                return;
            }
            String assertionPayload = assertionPayload(exchange);
            String requestBody = new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8);
            if (!assertionPayload.contains("\"subjectType\":\"SYSTEM_PROCESS\"")
                    || !assertionPayload.contains("\"callerType\":\"SYSTEM_PROCESS\"")
                    || !assertionPayload.contains("\"data-sync:upsert\"")) {
                respond(exchange, 401, "{\"error\":\"system data-sync assertion is required\"}");
                return;
            }
            if (requestBody.contains("\"records\"")
                    || !requestBody.contains("\"trace\"") || !requestBody.contains("\"operations\"")
                    || !requestBody.contains("\"authContext\"")
                    || !requestBody.contains("\"subjectId\":\"system:produs-safe-knowledge-sync\"")
                    || !requestBody.contains("\"grantedScopes\":[\"data-sync:upsert\"]")
                    || !requestBody.contains("\"type\":\"UPSERT\"")
                    || !requestBody.contains("\"vectorSpace\":\"service-category\"")
                    || !requestBody.contains("\"vectorSpace\":\"service-module\"")
                    || !requestBody.contains("\"vectorSpace\":\"package-template\"")
                    || !requestBody.contains("\"vectorSpace\":\"milestone-template\"")
                    || !requestBody.contains("\"vectorSpace\":\"acceptance-criteria-template\"")
                    || !requestBody.contains("\"vectorSpace\":\"evidence-template\"")
                    || !requestBody.contains("\"vectorSpace\":\"scanner-tool-description\"")
                    || !requestBody.contains("\"vectorSpace\":\"case-pattern\"")
                    || !requestBody.contains("\"identity\"")
                    || !requestBody.contains("\"sourceRecordVersion\"")) {
                respond(exchange, 400, "{\"error\":\"canonical trace and operations are required\"}");
                return;
            }
            respond(exchange, 200, """
                    {
                      "status": "accepted",
                      "providerRequestId": "loom-data-sync-request",
                      "totalOperations": 2,
                      "succeededOperations": 2,
                      "failedOperations": 0,
                      "errors": []
                    }
                    """);
        });
        server.start();
    }

    private static void handleRuntimeQuery(HttpExchange exchange, boolean persistent) throws IOException {
        if (!privateRuntimeAuthorized(exchange)) {
            respond(exchange, 401, "{\"error\":\"unauthorized\"}");
            return;
        }
        String requestBody = new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8);
        if (!requestBody.contains("\"query\"") || !requestBody.contains("\"conversationId\"")
                || !requestBody.contains("\"mode\"") || !requestBody.contains("\"position\"")
                || requestBody.contains("\"message\"") || requestBody.contains("\"allowedActions\"")) {
            respond(exchange, 400, "{\"error\":\"query and conversationId are required\"}");
            return;
        }
        String assertionPayload = assertionPayload(exchange);
        if (requestBody.contains("\"conversationId\":\"loom-session-123\"")
                || assertionPayload.contains("\"sessionId\":\"loom-session-123\"")) {
            respond(exchange, 400, "{\"error\":\"private runtime conversation id must be scoped by ProdUS\"}");
            return;
        }
        if (requestBody.contains("\"pageType\":\"owner-intake-analysis\"")) {
            if (!requestBody.contains("\"contextVersion\":\"produs-owner-intake-analysis-v5\"")
                    || !requestBody.contains("\"actionProfile\":\"loomai-productization-intake-analysis\"")
                    || !requestBody.contains("\"runtimeActionPolicy\":\"analysis-only-no-mutations-no-confirmed-actions\"")
                    || !requestBody.contains("Do not return CLARIFICATION_REQUIRED")
                    || !requestBody.contains("missingOptionalDataPolicy")
                    || !requestBody.contains("\"temporaryAccessUrl\"")
                    || !requestBody.contains("\"mode\":\"thinker\"")
                    || requestBody.contains("\"allowedActions\"")) {
                respond(exchange, 400, "{\"error\":\"completion-oriented intake analysis contract is required\"}");
                return;
            }
            String strictJson = """
                    {
                      "draftName": "Inventory Launch Desk",
                      "outcomeSummary": "Prepare Inventory Launch Desk for production readiness with scanner-backed evidence.",
                      "projectDescription": "Inventory Launch Desk helps product owners understand launch-readiness gaps before onboarding external customers. Production-ready means API security, operational evidence, and scanner-backed readiness are visible before workspace creation.",
                      "businessProblem": "The owner needs a credible production-readiness path before launch.",
                      "targetUsers": "Product owners and delivery leads",
                      "stage": "PROTOTYPE",
                      "stack": "Spring Boot, PostgreSQL, Next.js",
                      "productUrl": "",
                      "repositoryUrl": "https://github.com/example/inventory-launch-desk",
                      "riskNotes": "API security and launch evidence need review.",
                      "analysisSummary": "Owner intake, repository URL, catalog snapshot, and the selected temporary document were used to produce product creation attributes.",
                      "coreCapabilities": ["Production-readiness analysis", "Scanner-backed evidence review"],
                      "businessOutcomes": ["Owner understands launch blockers"],
                      "readinessGoals": ["Confirm API security controls", "Create scanner-backed launch evidence"],
                      "recommendedServices": ["API security review"],
                      "recommendedServiceModules": [
                        {
                          "moduleCode": "security.api_review",
                          "moduleName": "API Security Review",
                          "categorySlug": "security",
                          "priority": "MUST",
                          "sequence": 1,
                          "reason": "Repository-backed productization should verify API auth, authorization, rate limits, and secret handling.",
                          "evidenceBasis": "Owner input and selected document both mention production readiness and external customer launch.",
                          "expectedOutcome": "Owners understand and reduce API launch risk.",
                          "confidence": 0.86
                        }
                      ],
                      "missingCatalogCoverage": [],
                      "scannerFocusAreas": ["API security", "Secrets handling", "Launch evidence"],
                      "suggestedNextSteps": ["Review the recommended service path", "Create the project when the owner accepts the analysis"],
                      "sourceInsights": ["Document: project-overview.md describes a prototype needing scanner-backed production evidence."],
                      "assumptions": ["External customer onboarding increases launch-readiness risk."],
                      "missingEvidence": [],
                      "documentUsage": [
                        {
                          "documentId": "doc-0",
                          "fileName": "project-overview.md",
                          "status": "USED",
                          "accessMethod": "TEMPORARY_URL",
                          "evidence": ["The document mentions scanner-backed production evidence."],
                          "reason": "Temporary URL content was opened and used for intake analysis."
                        }
                      ]
                    }
                    """;
            respond(exchange, 200, """
                    {
                      "success": false,
                      "type": "CLARIFICATION_REQUIRED",
                      "answer": %s,
                      "safeSummary": %s,
                      "conversationId": "loom-intake-analysis-123",
                      "providerRequestId": "loom-intake-request",
                      "fallbackReason": "CLARIFICATION_REQUIRED",
                      "metadata": {"requestId": "loom-intake-request"}
                    }
                    """.formatted(HTTP_OBJECT_MAPPER.writeValueAsString(strictJson), HTTP_OBJECT_MAPPER.writeValueAsString(strictJson)));
            return;
        }
        boolean expectedActionHint = persistent
                ? requestBody.contains("\"actionProfile\":\"loomai-productization-read\"")
                : requestBody.contains("\"actionProfile\":\"loomai-productization-explain-only\"")
                        && requestBody.contains("\"availableActionGroups\":[]");
        if (!requestBody.contains("\"productSummary\"") || !requestBody.contains("\"scannerSummary\"")
                || !expectedActionHint
                || requestBody.contains("sk-test-secret") || requestBody.contains("api.example.test")) {
            respond(exchange, 400, "{\"error\":\"safe context enrichment is required\"}");
            return;
        }
        if (requestBody.contains("force fallback")) {
            respond(exchange, 503, "{\"error\":\"temporarily unavailable\"}");
            return;
        }
        if (persistent && requestBody.contains("force access denied once")
                && conversationAccessDeniedAttempts.getAndIncrement() == 0) {
            respond(exchange, 200, """
                    {
                      "success": false,
                      "type": "ACCESS_DENIED",
                      "answer": "Access denied to conversation",
                      "safeSummary": "Access denied to conversation",
                      "errorCode": "ACCESS_DENIED",
                      "conversationId": "denied-conversation",
                      "metadata": {"requestId": "loom-denied-request"}
                    }
                    """);
            return;
        }
        respond(exchange, 200, """
                {
                  "success": true,
                  "type": "INFORMATION_PROVIDED",
                  "answer": "Use scanner evidence and product context to prioritize readiness.",
                  "safeSummary": "Use scanner evidence and product context to prioritize readiness.",
                  "conversationId": "loom-session-123",
                  "providerRequestId": "loom-result-request",
                  "sources": [{"type": "scanner", "title": "Scanner evidence"}],
                  "actions": [{"name": "produs.scan.start", "label": "Prepare scanner run", "confirmationRequired": true, "rationale": "Validate current evidence before launch.", "riskLevel": "medium"}],
                  "metadata": {"requestId": "loom-result-request"}
                }
                """);
    }

    private static boolean privateRuntimeAuthorized(HttpExchange exchange) {
        String runtimeKey = exchange.getRequestHeaders().getFirst("X-AIFABRIC-RUNTIME-API-KEY");
        String authorization = exchange.getRequestHeaders().getFirst("X-AIFABRIC-RUNTIME-AUTHORIZATION");
        if (!"test-runtime-api-key".equals(runtimeKey) || authorization == null || !authorization.startsWith("Bearer ")) {
            return false;
        }
        try {
            String assertion = authorization.substring("Bearer ".length());
            String[] segments = assertion.split("\\.");
            if (segments.length != 3 || !"rpa1".equals(segments[0])) {
                return false;
            }
            byte[] expectedSignature = hmacSha256(segments[1]);
            byte[] actualSignature = Base64.getUrlDecoder().decode(segments[2]);
            String payload = new String(Base64.getUrlDecoder().decode(segments[1]), StandardCharsets.UTF_8);
            return MessageDigest.isEqual(expectedSignature, actualSignature)
                    && payload.contains("\"iss\":\"produs-staging-backend\"")
                    && payload.contains("\"aud\":\"produs-staging\"")
                    && payload.contains("\"deploymentId\":\"dep-7706fafb\"")
                    && payload.contains("\"customerId\":\"produs-staging\"")
                    && payload.contains("\"authMode\":\"PRIVATE_RUNTIME_BACKEND_MEDIATED\"")
                    && (
                        (
                            payload.contains("\"callerType\":\"TRUSTED_BACKEND\"")
                                    && payload.contains("\"chat:query\"")
                                    && payload.contains("\"chat:suggestions\"")
                                    && payload.contains("\"chat:conversations\"")
                        )
                        || (
                            payload.contains("\"callerType\":\"SYSTEM_PROCESS\"")
                                    && payload.contains("\"data-sync:upsert\"")
                        )
                    );
        } catch (Exception exception) {
            return false;
        }
    }

    private static String assertionPayload(HttpExchange exchange) {
        String authorization = exchange.getRequestHeaders().getFirst("X-AIFABRIC-RUNTIME-AUTHORIZATION");
        if (authorization == null || !authorization.startsWith("Bearer ")) {
            return "";
        }
        String[] segments = authorization.substring("Bearer ".length()).split("\\.");
        if (segments.length != 3) {
            return "";
        }
        return new String(Base64.getUrlDecoder().decode(segments[1]), StandardCharsets.UTF_8);
    }

    private static byte[] hmacSha256(String payloadSegment) throws Exception {
        Mac mac = Mac.getInstance("HmacSHA256");
        mac.init(new SecretKeySpec("test-loomai-private-runtime-secret-32".getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
        return mac.doFinal(payloadSegment.getBytes(StandardCharsets.UTF_8));
    }

    private static void respond(HttpExchange exchange, int status, String body) throws IOException {
        byte[] payload = body.getBytes(StandardCharsets.UTF_8);
        exchange.getResponseHeaders().add("Content-Type", "application/json");
        exchange.getResponseHeaders().add("X-Request-ID", "loom-staging-request");
        exchange.sendResponseHeaders(status, payload.length);
        exchange.getResponseBody().write(payload);
        exchange.close();
    }

    private User saveUser(String email, User.UserRole role) {
        User user = new User();
        user.setEmail(email);
        user.setFirstName("Loom");
        user.setLastName("Tester");
        user.setRole(role);
        user.setSupabaseId(email);
        return userRepository.save(user);
    }

    private ProductProfile saveProduct(User owner) {
        ProductProfile product = new ProductProfile();
        product.setOwner(owner);
        product.setName("LoomAI Scanner Product");
        product.setSummary("Product used for LoomAI staging integration tests. API_KEY=sk-test-secret should be redacted.");
        product.setBusinessStage(ProductProfile.BusinessStage.PROTOTYPE);
        product.setProductUrl("https://api.example.test/private");
        return productRepository.save(product);
    }

    private ServiceModule saveCatalogRecord() {
        return moduleRepository.findByStableCode("security.api_review")
                .orElseGet(() -> createCatalogRecord());
    }

    private ServiceModule createCatalogRecord() {
        ServiceCategory category = categoryRepository.findBySlug("security").orElseGet(() -> {
            ServiceCategory created = new ServiceCategory();
            created.setName("Security");
            created.setSlug("security");
            created.setDescription("Security review and production hardening.");
            return categoryRepository.save(created);
        });

        ServiceModule module = new ServiceModule();
        module.setCategory(category);
        module.setName("API Security Review");
        module.setSlug("api-security-review");
        module.setStableCode("security.api_review");
        module.setDescription("Review API auth, authorization, rate limits, and secrets handling.");
        module.setOwnerOutcome("Owners understand and reduce API launch risk.");
        return moduleRepository.save(module);
    }

    private void saveSafeKnowledgeTemplateRecords(ServiceModule serviceModule) {
        PackageTemplate packageTemplate = new PackageTemplate();
        packageTemplate.setName("Security Launch Package");
        packageTemplate.setSlug("security-launch-package");
        packageTemplate.setDescription("Package template for API and launch security readiness.");
        packageTemplate.setCustomerFit("Prototype or beta product preparing for external API users.");
        packageTemplate.setOutcomeSummary("Security risks are scoped, reviewed, and ready for governed remediation.");
        packageTemplate.setTargetProductStage("BETA");
        packageTemplate.setTimelineRange("2-3 weeks");
        packageTemplate.setBudgetRange("$20K-$60K");
        packageTemplate = packageTemplateRepository.save(packageTemplate);

        PackageTemplateModule packageModule = new PackageTemplateModule();
        packageModule.setTemplate(packageTemplate);
        packageModule.setServiceModule(serviceModule);
        packageModule.setSequenceOrder(1);
        packageModule.setRequired(true);
        packageModule.setPhaseName("Review");
        packageModule.setRationale("API security review should happen before launch-readiness decisions.");
        packageTemplateModuleRepository.save(packageModule);

        saveTemplateDefinition(
                "milestone-security-review",
                CatalogTemplateDefinition.TemplateType.MILESTONE,
                "Security review milestone",
                "Milestone template for reviewing API security readiness.",
                "Service plan, API inventory, owner risk tolerance.",
                "Review API controls, document blockers, and produce an owner decision.",
                "{\"milestone\":\"object\",\"decision\":\"enum\"}",
                1
        );
        saveTemplateDefinition(
                "acceptance-security-review",
                CatalogTemplateDefinition.TemplateType.ACCEPTANCE_CRITERION,
                "Security acceptance criteria",
                "Acceptance criteria template for API security work.",
                "Milestone, service module, evidence links.",
                "Define passed, failed, and change-request conditions for security review.",
                "{\"criteria\":\"array\",\"status\":\"enum\"}",
                2
        );
        saveTemplateDefinition(
                "evidence-security-review",
                CatalogTemplateDefinition.TemplateType.EVIDENCE,
                "Security evidence template",
                "Evidence template for API security review.",
                "Scanner summary, owner notes, remediation evidence.",
                "Collect reviewed findings, remediation notes, and sign-off material.",
                "{\"evidence\":\"array\",\"reviewStatus\":\"enum\"}",
                3
        );
    }

    private PackageInstance savePackage(User owner, ProductProfile product) {
        PackageInstance packageInstance = new PackageInstance();
        packageInstance.setOwner(owner);
        packageInstance.setProductProfile(product);
        packageInstance.setName("LoomAI delivery package");
        packageInstance.setSummary("Package used to verify workspace-scoped assistant access.");
        packageInstance.setStatus(PackageInstance.PackageStatus.ACTIVE_DELIVERY);
        return packageRepository.save(packageInstance);
    }

    private ProjectWorkspace saveWorkspace(User owner, PackageInstance packageInstance, User teamLead) {
        ProjectWorkspace workspace = new ProjectWorkspace();
        workspace.setOwner(owner);
        workspace.setPackageInstance(packageInstance);
        workspace.setName("LoomAI participant workspace");
        workspace.setStatus(ProjectWorkspace.WorkspaceStatus.ACTIVE_DELIVERY);
        workspace = workspaceRepository.save(workspace);

        WorkspaceParticipant participant = new WorkspaceParticipant();
        participant.setWorkspace(workspace);
        participant.setUser(teamLead);
        participant.setAddedBy(owner);
        participant.setRole(WorkspaceParticipant.ParticipantRole.TEAM_LEAD);
        participant.setActive(true);
        participantRepository.save(participant);
        return workspace;
    }

    private void saveTemplateDefinition(
            String slug,
            CatalogTemplateDefinition.TemplateType type,
            String name,
            String description,
            String requiredInputs,
            String content,
            String outputContract,
            int sortOrder
    ) {
        CatalogTemplateDefinition definition = new CatalogTemplateDefinition();
        definition.setSlug(slug);
        definition.setTemplateType(type);
        definition.setName(name);
        definition.setDescription(description);
        definition.setRequiredInputs(requiredInputs);
        definition.setContent(content);
        definition.setOutputContract(outputContract);
        definition.setSortOrder(sortOrder);
        templateDefinitionRepository.save(definition);
    }

    private void saveTeamAndSoloExpertProfiles() {
        User manager = saveUser("loom-staging-team-manager@produs.test", User.UserRole.TEAM_MANAGER);
        Team team = new Team();
        team.setManager(manager);
        team.setName("Northstar LoomAI Team");
        team.setHeadline("Backend and production readiness team");
        team.setDescription("Public team profile for service delivery and productization support.");
        team.setBio("Helps owners move cloud, security, and backend services into governed delivery.");
        team.setVerificationStatus(Team.VerificationStatus.VERIFIED);
        teamRepository.save(team);

        User specialist = saveUser("loom-staging-solo-specialist@produs.test", User.UserRole.SPECIALIST);
        ExpertProfile profile = new ExpertProfile();
        profile.setUser(specialist);
        profile.setDisplayName("Priya LoomAI");
        profile.setHeadline("Solo expert for readiness reviews");
        profile.setBio("Supports launch readiness, evidence review, and secure API delivery.");
        profile.setSkills("security,launch-readiness,evidence-review");
        profile.setAvailability(ExpertProfile.Availability.AVAILABLE);
        profile.setSoloMode(true);
        expertProfileRepository.save(profile);
    }

    private RequestPostProcessor auth(User user) {
        return authentication(new UsernamePasswordAuthenticationToken(
                user,
                "n/a",
                List.of(new SimpleGrantedAuthority("ROLE_" + user.getRole().name()))
        ));
    }
}
