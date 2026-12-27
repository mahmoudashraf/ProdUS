package com.produs.platform;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.produs.catalog.PackageTemplate;
import com.produs.catalog.PackageTemplateModule;
import com.produs.catalog.PackageTemplateModuleRepository;
import com.produs.catalog.PackageTemplateRepository;
import com.produs.catalog.ServiceCategory;
import com.produs.catalog.ServiceCategoryRepository;
import com.produs.catalog.ServiceDependency;
import com.produs.catalog.ServiceDependencyRepository;
import com.produs.catalog.ServiceModule;
import com.produs.catalog.ServiceModuleRepository;
import com.produs.entity.User;
import com.produs.repository.UserRepository;
import com.produs.service.S3Service;
import com.produs.teams.Team;
import com.produs.teams.TeamMember;
import com.produs.teams.TeamMemberRepository;
import com.produs.teams.TeamCapability;
import com.produs.teams.TeamCapabilityRepository;
import com.produs.teams.TeamRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.test.annotation.DirtiesContext;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.request.RequestPostProcessor;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.HexFormat;
import java.util.UUID;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.doNothing;
import static org.mockito.Mockito.when;
import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.greaterThan;
import static org.hamcrest.Matchers.hasSize;
import static org.hamcrest.Matchers.nullValue;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.authentication;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@DirtiesContext(classMode = DirtiesContext.ClassMode.AFTER_EACH_TEST_METHOD)
class ProductizationWorkflowIntegrationTest {
    @Autowired org.springframework.jdbc.core.JdbcTemplate talentDb;
    @Autowired com.produs.experts.ExpertProfileRepository people;
    // Fixture creation here is offline; the binding itself is exercised by ProductRepositorySetupTest.
    @MockBean com.produs.review.ProductRepositorySetup repositorySetup;

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @Autowired
    private com.produs.product.ProductProfileRepository profiles;

    @Autowired
    private UserRepository userRepository;

    @Autowired
    private ServiceCategoryRepository categoryRepository;

    @Autowired
    private ServiceModuleRepository moduleRepository;

    @Autowired
    private ServiceDependencyRepository dependencyRepository;

    @Autowired
    private PackageTemplateRepository packageTemplateRepository;

    @Autowired
    private PackageTemplateModuleRepository packageTemplateModuleRepository;

    @Autowired
    private TeamRepository teamRepository;

    @Autowired
    private TeamMemberRepository teamMemberRepository;

    @Autowired
    private TeamCapabilityRepository capabilityRepository;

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

    @Test
    void aiAssistedProductCreationStoresPrivateAttachmentsAndTemporaryAiShare() throws Exception {
        User owner = saveUser("owner-ai-create@produs.test", User.UserRole.PRODUCT_OWNER);
        MockMultipartFile brief = new MockMultipartFile(
                "files",
                "inventory-readiness.md",
                "application/octet-stream",
                "Inventory sync prototype needs launch readiness, database migration proof, and operating runbooks.".getBytes(StandardCharsets.UTF_8)
        );

        MvcResult analysisResult = mockMvc.perform(multipart("/api/products/ai-assisted/analyze")
                        .file(brief)
                        .param("ownerMessage", "Inventory Sync should become a paid operations product for retail teams.")
                        .param("productName", "Inventory Sync Launch Desk")
                        .param("businessStage", "PROTOTYPE")
                        .param("techStack", "Next.js, Spring Boot, PostgreSQL")
                        .param("repositoryUrl", "https://github.com/example/inventory-sync")
                        .param("knownRisks", "Migrations and runbook evidence are incomplete.")
                        .param("aiSharedFileIndexes", "0")
                        .with(auth(owner)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.intent.status").value("READY_FOR_ACTION"))
                .andExpect(jsonPath("$.intent.consentToken").exists())
                .andExpect(jsonPath("$.intent.idempotencyKey").exists())
                .andExpect(jsonPath("$.analysis.productName").value("Inventory Sync Launch Desk"))
                .andExpect(jsonPath("$.attachments", hasSize(1)))
                .andExpect(jsonPath("$.attachments[0].fileName").value("inventory-readiness.md"))
                .andExpect(jsonPath("$.attachments[0].contentType").value("text/markdown"))
                .andExpect(jsonPath("$.attachments[0].aiShareRequested").value(true))
                .andExpect(jsonPath("$.attachments[0].aiAccessExpiresAt").exists())
                .andExpect(jsonPath("$.aiSharedDocuments", hasSize(1)))
                .andExpect(jsonPath("$.assistant.fallbackReason").value("LOOMAI_DISABLED"))
                .andExpect(jsonPath("$.aiApplied").value(false))
                .andReturn();

        JsonNode body = objectMapper.readTree(analysisResult.getResponse().getContentAsString());
        ObjectNode actionPayload = (ObjectNode) body.path("runtimeActionPayload").deepCopy();
        ObjectNode documentUsage = actionPayload.putArray("documentUsage").addObject();
        documentUsage.put("documentId", body.path("attachments").get(0).path("id").asText());
        documentUsage.put("fileName", "inventory-readiness.md");
        documentUsage.put("status", "USED");
        documentUsage.put("accessMethod", "TEMPORARY_URL");
        documentUsage.putArray("evidence")
                .add("Temporary access opened the inventory readiness document for creation analysis.");
        MvcResult actionResult = mockMvc.perform(post("/mcp")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "jsonrpc", "2.0",
                                "id", "create-project",
                                "method", "tools/call",
                                "params", Map.of(
                                        "name", "produs.productization_project.create",
                                        "arguments", objectMapper.convertValue(actionPayload, Map.class)
                                )
                        ))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.result.structuredContent.status").value("OK"))
                .andExpect(jsonPath("$.result.structuredContent.productId").exists())
                .andExpect(jsonPath("$.result.structuredContent.productName").value("Inventory Sync Launch Desk"))
                .andExpect(jsonPath("$.result.structuredContent.createdByAi").value(false))
                .andExpect(jsonPath("$.result.structuredContent.aiSourceAttachmentCount").value(1))
                .andReturn();

        JsonNode actionBody = objectMapper.readTree(actionResult.getResponse().getContentAsString());
        String productId = actionBody.path("result").path("structuredContent").path("productId").asText();
        String attachmentId = body.path("attachments").get(0).path("id").asText();

        mockMvc.perform(get("/api/products/{id}", productId).with(auth(owner)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.name").value("Inventory Sync Launch Desk"));

        mockMvc.perform(get("/api/product-attachments")
                        .param("productId", productId)
                        .with(auth(owner)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(1)))
                .andExpect(jsonPath("$[0].fileName").value("inventory-readiness.md"));

        mockMvc.perform(get("/api/product-attachments/{id}/download-url", attachmentId).with(auth(owner)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.url", containsString("https://storage.produs.test/signed/project-attachments/intents/")));
    }

    @Test
    void existingProductAiRefreshUsesSelectedProductAndDoesNotMutate() throws Exception {
        User owner = saveUser("owner-ai-refresh@produs.test", User.UserRole.PRODUCT_OWNER);
        User anotherOwner = saveUser("owner-ai-refresh-other@produs.test", User.UserRole.PRODUCT_OWNER);

        ObjectNode productPayload = objectMapper.createObjectNode();
        productPayload.put("name", "Inventory Pilot Desk");
        productPayload.put("summary", "Prototype for retail teams to prepare inventory operations before launch.");
        productPayload.put("businessStage", "PROTOTYPE");
        productPayload.put("techStack", "Next.js, Spring Boot, PostgreSQL");
        productPayload.put("productUrl", "https://inventory-pilot.example.com");
        productPayload.put("repositoryUrl", "https://github.com/example/inventory-pilot");
        productPayload.put("riskProfile", "Needs scanner proof and deployment runbook.");

        MvcResult createResult = mockMvc.perform(post("/api/products")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(productPayload))
                        .with(auth(owner)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.name").value("Inventory Pilot Desk"))
                .andReturn();
        UUID productId = UUID.fromString(objectMapper.readTree(createResult.getResponse().getContentAsString()).path("id").asText());

        mockMvc.perform(multipart("/api/products/{id}/ai-assisted/analyze", productId)
                        .param("ownerMessage", "Suggest a clearer startup-owner product brief if needed.")
                        .with(auth(owner)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.intent.status").value("READY_FOR_ACTION"))
                .andExpect(jsonPath("$.analysis.productName").value("Inventory Pilot Desk"))
                .andExpect(jsonPath("$.analysis.summary", containsString("Current product profile")))
                .andExpect(jsonPath("$.aiApplied").value(false));

        mockMvc.perform(get("/api/products/{id}", productId).with(auth(owner)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.name").value("Inventory Pilot Desk"))
                .andExpect(jsonPath("$.summary").value("Prototype for retail teams to prepare inventory operations before launch."));

        mockMvc.perform(multipart("/api/products/{id}/ai-assisted/analyze", productId)
                        .param("ownerMessage", "Try to inspect another owner product.")
                        .with(auth(anotherOwner)))
                .andExpect(status().isForbidden());
    }

    @Test
    void aiAssistedProductCreationRejectsDifferentOwnerWithActionMessage() throws Exception {
        User owner = saveUser("owner-ai-create-owner@produs.test", User.UserRole.PRODUCT_OWNER);
        User otherOwner = saveUser("other-ai-create-owner@produs.test", User.UserRole.PRODUCT_OWNER);

        JsonNode body = analyzeAiProject(owner);
        String intentId = body.path("intent").path("id").asText();
        JsonNode actionPayload = body.path("runtimeActionPayload");

        mockMvc.perform(post("/api/products/ai-assisted/intents/{intentId}/create", intentId)
                        .with(auth(otherOwner))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(actionPayload)))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.type").value("https://api.produs.com/errors/project-creation-action"))
                .andExpect(jsonPath("$.title").value("AI Product Creation Action Rejected"))
                .andExpect(jsonPath("$.detail").value("This creation action belongs to a different signed-in user. Re-run analysis from this account."))
                .andExpect(jsonPath("$.errorCode").value("AI_CREATION_INTENT_OWNER_MISMATCH"));
    }

    @Test
    void aiAssistedProductCreationRejectsStaleActionPayloadWithActionMessage() throws Exception {
        User owner = saveUser("owner-ai-create-stale@produs.test", User.UserRole.PRODUCT_OWNER);

        JsonNode body = analyzeAiProject(owner);
        String intentId = body.path("intent").path("id").asText();
        ObjectNode stalePayload = (ObjectNode) body.path("runtimeActionPayload").deepCopy();
        stalePayload.put("consentToken", "pcint_stale");

        mockMvc.perform(post("/api/products/ai-assisted/intents/{intentId}/create", intentId)
                        .with(auth(owner))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(stalePayload)))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.type").value("https://api.produs.com/errors/project-creation-action"))
                .andExpect(jsonPath("$.title").value("AI Product Creation Action Rejected"))
                .andExpect(jsonPath("$.detail").value("This action payload is stale. Use the latest AI analysis result."))
                .andExpect(jsonPath("$.errorCode").value("AI_CREATION_CONSENT_INVALID"));
    }

    @Test
    void deleteCurrentCartClearsDraftPlanningAndReturnsFreshEmptyDraft() throws Exception {
        User owner = saveUser("owner-cart-delete@produs.test", User.UserRole.PRODUCT_OWNER);
        PlatformCatalog catalog = saveCatalog();

        MvcResult productResult = mockMvc.perform(post("/api/products")
                        .with(auth(owner))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "name": "Draft Delete OS",
                                  "summary": "Owner wants to reset a selected plan",
                                  "businessStage": "PROTOTYPE"
                                }
                                """))
                .andExpect(status().isOk())
                .andReturn();
        UUID productId = readId(productResult);

        mockMvc.perform(put("/api/productization-cart/current")
                        .with(auth(owner))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "productProfileId": "%s",
                                  "title": "Draft Delete OS launch plan",
                                  "businessGoal": "Reset the draft safely"
                                }
                                """.formatted(productId)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.productProfile.id").value(productId.toString()));

        mockMvc.perform(post("/api/productization-cart/services")
                        .with(auth(owner))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "serviceModuleId": "%s",
                                  "notes": "This selected service should be removed with the draft."
                                }
                                """.formatted(catalog.launchReadiness().getId())))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.serviceItems", hasSize(1)));

        MvcResult deleteResult = mockMvc.perform(delete("/api/productization-cart/current")
                        .with(auth(owner)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("DRAFT"))
                .andExpect(jsonPath("$.title").value("Product Plan"))
                .andExpect(jsonPath("$.productProfile").value(nullValue()))
                .andExpect(jsonPath("$.businessGoal").value(nullValue()))
                .andExpect(jsonPath("$.serviceItems", hasSize(0)))
                .andExpect(jsonPath("$.talentItems", hasSize(0)))
                .andExpect(jsonPath("$.startReadiness.status").value("NEEDS_PRODUCT"))
                .andReturn();
        UUID emptyDraftId = readId(deleteResult);

        mockMvc.perform(get("/api/productization-cart/current")
                        .with(auth(owner)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.id").value(emptyDraftId.toString()))
                .andExpect(jsonPath("$.productProfile").value(nullValue()))
                .andExpect(jsonPath("$.serviceItems", hasSize(0)))
                .andExpect(jsonPath("$.talentItems", hasSize(0)));
    }

    @Test
    void cartAppliesPackageTemplateAndEnforcesCatalogBlockersBeforeConversion() throws Exception {
        User owner = saveUser("owner-cart-governance@produs.test", User.UserRole.PRODUCT_OWNER);
        PlatformCatalog catalog = saveCatalog();
        PackageTemplate template = savePackageTemplate(catalog);

        MvcResult productResult = mockMvc.perform(post("/api/products")
                        .with(auth(owner))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "name": "Governance Cart OS",
                                  "summary": "Owner-led product needing a launch service plan",
                                  "businessStage": "PROTOTYPE",
                                  "techStack": "Next.js, Spring Boot, PostgreSQL",
                                  "riskProfile": "Launch readiness depends on security review"
                                }
                                """))
                .andExpect(status().isOk())
                .andReturn();
        UUID productId = readId(productResult);

        mockMvc.perform(put("/api/productization-cart/current")
                        .with(auth(owner))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "productProfileId": "%s",
                                  "title": "Governance Cart OS launch plan",
                                  "businessGoal": "Launch with evidence-backed security and operational readiness"
                                }
                                """.formatted(productId)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.productProfile.id").value(productId.toString()));

        mockMvc.perform(post("/api/productization-cart/services")
                        .with(auth(owner))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "serviceModuleId": "%s",
                                  "notes": "Owner selected launch readiness first."
                                }
                                """.formatted(catalog.launchReadiness().getId())))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.serviceItems", hasSize(1)))
                .andExpect(jsonPath("$.catalogEvaluation.blockerCount").value(1))
                .andExpect(jsonPath("$.catalogEvaluation.recommendations[0].recommendedModule.name").value("Security Review"))
                .andExpect(jsonPath("$.startReadiness.status").value("NEEDS_FIXES"))
                .andExpect(jsonPath("$.startReadiness.ready").value(false))
                .andExpect(jsonPath("$.startReadiness.gaps[0].title").value("Security Review"))
                .andExpect(jsonPath("$.startReadiness.gaps[0].actionLabel").value("Add required service"));

        mockMvc.perform(post("/api/productization-cart/convert")
                        .with(auth(owner))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                { "projectName": "Governance Cart OS workspace" }
                """))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.detail").value(containsString("Security Review")))
                .andExpect(jsonPath("$.missingServices[0].name").value("Security Review"))
                .andExpect(jsonPath("$.nextBestActions[0]").value(containsString("Resolve blocker dependencies")));

        mockMvc.perform(post("/api/productization-cart/templates/{templateId}/apply", template.getId())
                        .with(auth(owner))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.serviceItems", hasSize(2)))
                .andExpect(jsonPath("$.catalogEvaluation.blockerCount").value(0))
                .andExpect(jsonPath("$.startReadiness.status").value("READY"))
                .andExpect(jsonPath("$.startReadiness.ready").value(true));

        mockMvc.perform(post("/api/productization-cart/templates/{templateId}/apply", template.getId())
                        .with(auth(owner))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.serviceItems", hasSize(2)))
                .andExpect(jsonPath("$.catalogEvaluation.blockerCount").value(0));

        MvcResult convertResult = mockMvc.perform(post("/api/productization-cart/convert")
                        .with(auth(owner))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                { "projectName": "Governance Cart OS workspace" }
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.cart.status").value("CONVERTED"))
                .andExpect(jsonPath("$.packageInstance.status").value("AWAITING_TEAM"))
                .andExpect(jsonPath("$.workspace.status").value("AWAITING_TEAM_PROPOSAL"))
                .andReturn();
        JsonNode converted = objectMapper.readTree(convertResult.getResponse().getContentAsString());
        UUID packageId = UUID.fromString(converted.get("packageInstance").get("id").asText());
        UUID workspaceId = UUID.fromString(converted.get("workspace").get("id").asText());

        mockMvc.perform(get("/api/packages/{id}/modules", packageId).with(auth(owner)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(2)))
                .andExpect(jsonPath("$[0].serviceModule.name").value("Launch Readiness"))
                .andExpect(jsonPath("$[1].serviceModule.name").value("Security Review"));

        MvcResult milestonesResult = mockMvc.perform(get("/api/workspaces/{id}/milestones", workspaceId).with(auth(owner)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(2)))
                .andReturn();
        UUID firstMilestoneId = UUID.fromString(objectMapper.readTree(milestonesResult.getResponse().getContentAsString()).get(0).get("id").asText());

        mockMvc.perform(get("/api/workspaces/milestones/{id}/deliverables", firstMilestoneId).with(auth(owner)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(2)));
    }

    @Test
    @org.springframework.test.context.jdbc.Sql({"/db/changelog/V061__expert_network.sql",
            "/db/changelog/V066__milestone_contributions.sql","/db/changelog/V071__team_coverage.sql"})
    void ownerCanRunProductizationWorkflowWithMockedPlatformData() throws Exception {
        User owner = saveUser("owner-workflow@produs.test", User.UserRole.PRODUCT_OWNER);
        User anotherOwner = saveUser("other-owner@produs.test", User.UserRole.PRODUCT_OWNER);
        User teamManager = saveUser("team-manager@produs.test", User.UserRole.TEAM_MANAGER);
        User specialist = saveUser("specialist@produs.test", User.UserRole.SPECIALIST);
        User invitedSpecialist = saveUser("invited-specialist@produs.test", User.UserRole.SPECIALIST);
        User soloExpert = saveUser("solo-expert@produs.test", User.UserRole.SPECIALIST);
        User admin = saveUser("admin-workflow@produs.test", User.UserRole.ADMIN);
        PlatformCatalog catalog = saveCatalog();
        Team recommendedTeam = saveRecommendedTeam(teamManager, catalog);
        mockMvc.perform(get("/api/teams")).andExpect(jsonPath("$",hasSize(0)));
        var lead=new com.produs.experts.ExpertProfile();
        lead.setUser(teamManager);
        lead.setDisplayName("Alex");
        lead.setSoloMode(false);
        people.save(lead);
        com.produs.talent.TalentFixture.vetted(talentDb,teamManager.getId(),lead.getId(),false,catalog.launchReadiness().getId());
        com.produs.talent.TalentFixture.vetted(talentDb,teamManager.getId(),recommendedTeam.getId(),true,catalog.launchReadiness().getId());

        mockMvc.perform(get("/api/catalog/categories"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(1)));

        mockMvc.perform(get("/api/teams"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(1)))
                .andExpect(jsonPath("$[0].name").value(recommendedTeam.getName()));

        mockMvc.perform(get("/api/teams/{id}", recommendedTeam.getId()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.name").value(recommendedTeam.getName()));

        mockMvc.perform(get("/api/teams/{id}/capabilities", recommendedTeam.getId()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(1)));

        mockMvc.perform(get("/api/catalog/dependencies").with(auth(owner)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(1)))
                .andExpect(jsonPath("$[0].sourceModule.id").value(catalog.launchReadiness().getId().toString()))
                .andExpect(jsonPath("$[0].dependsOnModule.id").value(catalog.securityReview().getId().toString()));

        mockMvc.perform(get("/api/catalog/dependencies")
                        .with(auth(owner))
                        .param("moduleId", catalog.launchReadiness().getId().toString()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(1)));

        mockMvc.perform(post("/api/mcp/invocations")
                        .with(auth(owner))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "toolName": "produs.product.create",
                                  "requestId": "mcp-test-request",
                                  "targetType": "PRODUCT_PROFILE",
                                  "targetId": "pending",
                                  "inputHash": "sha256:test",
                                  "status": "SUCCEEDED",
                                  "backendStatus": 200
                                }
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.toolName").value("produs.product.create"))
                .andExpect(jsonPath("$.role").value("PRODUCT_OWNER"));

        mockMvc.perform(get("/api/mcp/invocations").with(auth(owner)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].toolName").value("produs.product.create"));

        mockMvc.perform(get("/api/mcp/invocations").with(auth(anotherOwner)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(0)));

        mockMvc.perform(post("/api/teams/{id}/members", recommendedTeam.getId())
                        .with(auth(teamManager))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "email": "%s",
                                  "role": "SPECIALIST"
                                }
                                """.formatted(specialist.getEmail())))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.user.email").value(specialist.getEmail()))
                .andExpect(jsonPath("$.role").value("SPECIALIST"));

        mockMvc.perform(get("/api/teams/{id}/members", recommendedTeam.getId()).with(auth(specialist)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(1)));

        mockMvc.perform(get("/api/teams/{id}/members", recommendedTeam.getId()).with(auth(anotherOwner)))
                .andExpect(status().isForbidden());

        mockMvc.perform(put("/api/expert-profiles/me")
                        .with(auth(soloExpert))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "displayName": "Aisha Rahman",
                                  "headline": "Independent backend and launch readiness expert",
                                  "bio": "Builds secure APIs, migration plans, and production launch evidence for owner-led products.",
                                  "profilePhotoUrl": "https://images.produs.test/aisha-profile.jpg",
                                  "coverPhotoUrl": "https://images.produs.test/aisha-cover.jpg",
                                  "location": "London, UK",
                                  "timezone": "Europe/London",
                                  "websiteUrl": "https://aisha.example",
                                  "portfolioUrl": "https://aisha.example/work",
                                  "skills": "Spring Boot, PostgreSQL, API security, launch readiness",
                                  "preferredProjectSize": "$25K-$80K",
                                  "availability": "AVAILABLE",
                                  "soloMode": true,
                                  "active": true
                                }
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.displayName").value("Aisha Rahman"))
                .andExpect(jsonPath("$.soloMode").value(true))
                .andExpect(jsonPath("$.profilePhotoUrl").value("https://images.produs.test/aisha-profile.jpg"));

        mockMvc.perform(get("/api/expert-profiles")).andExpect(jsonPath("$",hasSize(0)));
        com.produs.talent.TalentFixture.vetted(talentDb,soloExpert.getId(),people.findByUserId(soloExpert.getId()).orElseThrow().getId(),false,catalog.launchReadiness().getId());
        mockMvc.perform(get("/api/expert-profiles").with(auth(owner)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].displayName").value("Aisha Rahman"));

        MvcResult publicExpertResult = mockMvc.perform(get("/api/expert-profiles"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].displayName").value("Aisha Rahman"))
                .andReturn();
        String publicExpertId = objectMapper.readTree(publicExpertResult.getResponse().getContentAsString()).get(0).get("id").asText();
        mockMvc.perform(get("/api/expert-profiles/{id}", publicExpertId))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.displayName").value("Aisha Rahman"));

        MvcResult soloTeamResult = mockMvc.perform(post("/api/teams")
                        .with(auth(soloExpert))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "name": "Aisha Launch Studio",
                                  "description": "Solo-led productization team for secure backend launches",
                                  "headline": "Secure backend launches without heavyweight staffing",
                                  "bio": "A focused expert-led team profile for API hardening, data migrations, and launch evidence.",
                                  "profilePhotoUrl": "https://images.produs.test/team-avatar.jpg",
                                  "coverPhotoUrl": "https://images.produs.test/team-cover.jpg",
                                  "websiteUrl": "https://studio.example",
                                  "timezone": "Europe/London",
                                  "capabilitiesSummary": "Backend rewrite, PostgreSQL migration, API security, launch readiness",
                                  "typicalProjectSize": "$40K-$120K",
                                  "verificationStatus": "VERIFIED",
                                  "active": true
                                }
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.name").value("Aisha Launch Studio"))
                .andExpect(jsonPath("$.verificationStatus").value("APPLIED"))
                .andExpect(jsonPath("$.headline").value("Secure backend launches without heavyweight staffing"))
                .andExpect(jsonPath("$.coverPhotoUrl").value("https://images.produs.test/team-cover.jpg"))
                .andReturn();
        UUID soloTeamId = readId(soloTeamResult);

        mockMvc.perform(put("/api/teams/{id}", soloTeamId)
                        .with(auth(soloExpert))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "name": "Aisha Launch Studio",
                                  "description": "Solo-led productization team for secure backend launches",
                                  "headline": "Backend launch studio for owner-led products",
                                  "bio": "Updated profile with launch governance, security proof, and database migration evidence.",
                                  "profilePhotoUrl": "https://images.produs.test/team-avatar-v2.jpg",
                                  "coverPhotoUrl": "https://images.produs.test/team-cover-v2.jpg",
                                  "websiteUrl": "https://studio.example",
                                  "timezone": "Europe/London",
                                  "capabilitiesSummary": "Backend rewrite, PostgreSQL migration, API security, launch readiness",
                                  "typicalProjectSize": "$40K-$120K",
                                  "verificationStatus": "VERIFIED",
                                  "active": true
                                }
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.headline").value("Backend launch studio for owner-led products"))
                .andExpect(jsonPath("$.profilePhotoUrl").value("https://images.produs.test/team-avatar-v2.jpg"));

        mockMvc.perform(get("/api/teams/{id}/members", soloTeamId).with(auth(soloExpert)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(1)))
                .andExpect(jsonPath("$[0].role").value("LEAD"));

        MvcResult invitationResult = mockMvc.perform(post("/api/teams/{id}/invitations", soloTeamId)
                        .with(auth(soloExpert))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "email": "%s",
                                  "role": "QUALITY_REVIEWER",
                                  "message": "Join the studio as launch evidence reviewer."
                                }
                                """.formatted(invitedSpecialist.getEmail())))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.email").value(invitedSpecialist.getEmail()))
                .andExpect(jsonPath("$.role").value("QUALITY_REVIEWER"))
                .andExpect(jsonPath("$.status").value("PENDING"))
                .andReturn();
        UUID invitationId = readId(invitationResult);

        mockMvc.perform(get("/api/teams/invitations/mine").with(auth(invitedSpecialist)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].team.id").value(soloTeamId.toString()))
                .andExpect(jsonPath("$[0].status").value("PENDING"));

        mockMvc.perform(put("/api/teams/invitations/{invitationId}", invitationId)
                        .with(auth(invitedSpecialist))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "status": "ACCEPTED"
                                }
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("ACCEPTED"));

        MvcResult pendingInvitationResult = mockMvc.perform(post("/api/teams/{id}/invitations", soloTeamId)
                        .with(auth(soloExpert))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "email": "future.reviewer@produs.test",
                                  "role": "ADVISOR",
                                  "message": "Join after account creation."
                                }
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("PENDING"))
                .andReturn();
        UUID pendingInvitationId = readId(pendingInvitationResult);

        mockMvc.perform(put("/api/teams/invitations/{invitationId}", pendingInvitationId)
                        .with(auth(soloExpert))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "status": "CANCELLED"
                                }
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("CANCELLED"));

        mockMvc.perform(get("/api/teams/{id}/members", soloTeamId).with(auth(invitedSpecialist)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(2)));

        MvcResult joinRequestResult = mockMvc.perform(post("/api/teams/{id}/join-requests", recommendedTeam.getId())
                        .with(auth(soloExpert))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "message": "I can support launch evidence and backend hardening for this delivery."
                                }
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("PENDING"))
                .andExpect(jsonPath("$.requester.email").value(soloExpert.getEmail()))
                .andReturn();
        UUID joinRequestId = readId(joinRequestResult);

        mockMvc.perform(get("/api/teams/join-requests/mine").with(auth(soloExpert)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].team.id").value(recommendedTeam.getId().toString()))
                .andExpect(jsonPath("$[0].status").value("PENDING"));

        mockMvc.perform(get("/api/teams/{id}/join-requests", recommendedTeam.getId()).with(auth(teamManager)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].requester.email").value(soloExpert.getEmail()));

        mockMvc.perform(put("/api/teams/join-requests/{requestId}", joinRequestId)
                        .with(auth(teamManager))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "status": "APPROVED",
                                  "reviewNote": "Approved for backend launch support."
                                }
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("APPROVED"))
                .andExpect(jsonPath("$.reviewedBy.email").value(teamManager.getEmail()));

        mockMvc.perform(get("/api/teams/{id}/members", recommendedTeam.getId()).with(auth(soloExpert)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(2)));

        MvcResult productResult = mockMvc.perform(post("/api/products")
                        .with(auth(owner))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "name": "Inventory OS",
                                  "summary": "Operational inventory platform for local distributors",
                                  "businessStage": "PROTOTYPE",
                                  "techStack": "Next.js, Spring Boot, PostgreSQL",
                                  "riskProfile": "Needs launch governance and security readiness"
                                }
                                """))
                .andExpect(status().isOk())
                .andExpect(header().exists("X-Request-ID"))
                .andExpect(jsonPath("$.name").value("Inventory OS"))
                .andReturn();
        UUID productId = readId(productResult);

        mockMvc.perform(post("/api/productization-engine/products/{id}/diagnoses", productId)
                        .with(auth(owner))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "businessGoal": "Prepare Inventory OS for production launch with payment, API, deployment, and monitoring evidence.",
                                  "currentProblems": "Auth, API, database, performance, support handoff, and deployment readiness are unknown.",
                                  "accessSignals": "Repository available, staging incomplete, monitoring not connected.",
                                  "summary": "Owner diagnosis for launch readiness."
                                }
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.aiReady").value(true))
                .andExpect(jsonPath("$.aiExecuted").value(false))
                .andExpect(jsonPath("$.findings", hasSize(greaterThan(1))))
                .andExpect(jsonPath("$.findings[0].title").value("Production readiness baseline"));

        mockMvc.perform(get("/api/productization-engine/products/{id}/diagnoses", productId).with(auth(owner)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(1)))
                .andExpect(jsonPath("$[0].findings", hasSize(greaterThan(1))));

        mockMvc.perform(get("/api/products/{id}", productId).with(auth(anotherOwner)))
                .andExpect(status().isForbidden());

        MvcResult requirementResult = mockMvc.perform(post("/api/requirements")
                        .with(auth(owner))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "productProfileId": "%s",
                                  "requestedServiceModuleId": "%s",
                                  "businessGoal": "Prepare the product for a controlled US launch",
                                  "currentProblems": "No delivery milestones or owner-ready evidence pack",
                                  "constraints": "Four week launch window",
                                  "riskSignals": "Security and operational readiness unknown",
                                  "requirementBrief": "Create launch readiness package",
                                  "status": "SUBMITTED"
                                }
                                """.formatted(productId, catalog.launchReadiness().getId())))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("SUBMITTED"))
                .andReturn();
        UUID requirementId = readId(requirementResult);

        MvcResult packageResult = mockMvc.perform(post("/api/packages/from-requirement/{id}", requirementId)
                        .with(auth(owner)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("AWAITING_TEAM"))
                .andReturn();
        UUID packageId = readId(packageResult);

        mockMvc.perform(get("/api/packages/{id}/modules", packageId).with(auth(owner)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(2)))
                .andExpect(jsonPath("$[0].serviceModule.name").value("Launch Readiness"))
                .andExpect(jsonPath("$[1].serviceModule.name").value("Security Review"));

        mockMvc.perform(get("/api/packages/{id}/team-recommendations", packageId).with(auth(owner)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].team.name").value("Launch Operations Team"))
                .andExpect(jsonPath("$[0].score").value(greaterThan(0.0)));

        mockMvc.perform(get("/api/ai/recommendations")
                        .with(auth(owner))
                        .param("sourceEntityType", "REQUIREMENT_INTAKE")
                        .param("sourceEntityId", requirementId.toString()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(1)))
                .andExpect(jsonPath("$[0].recommendationType").value("PACKAGE_COMPOSITION"))
                .andExpect(jsonPath("$[0].promptVersion").value("rules-v1"))
                .andExpect(jsonPath("$[0].outputJson").value(containsString("RULES_FALLBACK")));

        MvcResult workspaceResult = mockMvc.perform(post("/api/workspaces")
                        .with(auth(owner))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "packageInstanceId": "%s",
                                  "name": "Inventory OS launch workspace",
                                  "status": "ACTIVE_DELIVERY"
                                }
                                """.formatted(packageId)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.name").value("Inventory OS launch workspace"))
                .andReturn();
        UUID workspaceId = readId(workspaceResult);

        String chatPath = "/api/workspaces/{id}/chat";
        mockMvc.perform(get(chatPath, workspaceId).with(auth(anotherOwner))).andExpect(status().isForbidden());
        mockMvc.perform(post(chatPath + "/messages", workspaceId).with(auth(anotherOwner))
                        .contentType(MediaType.APPLICATION_JSON).content("{\"body\":\"Not allowed\"}"))
                .andExpect(status().isForbidden());
        mockMvc.perform(get(chatPath, workspaceId).with(auth(owner)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.threadId").doesNotExist())
                .andExpect(jsonPath("$.participants", hasSize(1)))
                .andExpect(jsonPath("$.messages", hasSize(0)));
        mockMvc.perform(post(chatPath + "/messages", workspaceId).with(auth(owner))
                        .contentType(MediaType.APPLICATION_JSON).content("{\"body\":\"Pilot update\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.threadId").isNotEmpty());
        mockMvc.perform(get(chatPath, workspaceId).with(auth(owner)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.messages[0].body").value("Pilot update"));

        mockMvc.perform(get("/api/workspaces/{id}/participants", workspaceId).with(auth(owner)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(1)))
                .andExpect(jsonPath("$[0].role").value("OWNER"));

        MvcResult proposalResult = mockMvc.perform(post("/api/commerce/packages/{id}/proposals", packageId)
                        .with(auth(teamManager))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "teamId": "%s",
                                  "title": "Launch readiness delivery proposal",
                                  "scope": "Deliver launch readiness evidence, security notes, and owner handoff support.",
                                  "assumptions": "Owner provides repo and deployment access before kickoff.",
                                  "timelineDays": 21,
                                  "currency": "USD",
                                  "fixedPriceCents": 1250000,
                                  "platformFeeCents": 150000,
                                  "status": "SUBMITTED"
                                }
                                """.formatted(recommendedTeam.getId())))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("SUBMITTED"))
                .andExpect(jsonPath("$.team.name").value("Launch Operations Team"))
                .andReturn();
        UUID proposalId = readId(proposalResult);

        mockMvc.perform(get("/api/notifications").with(auth(owner)).param("status", "UNREAD"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[?(@.type == 'PROPOSAL_SUBMITTED')]", hasSize(greaterThan(0))));

        mockMvc.perform(get("/api/commerce/packages/{id}/proposals", packageId).with(auth(owner)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(1)))
                .andExpect(jsonPath("$[0].title").value("Launch readiness delivery proposal"));

        mockMvc.perform(get("/api/commerce/packages/{id}/proposals", packageId).with(auth(anotherOwner)))
                .andExpect(status().isForbidden());

        mockMvc.perform(get("/api/commerce/proposals").with(auth(specialist)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(1)));

        talentDb.update("update talent_applications set curated=false where id=?",recommendedTeam.getId());
        mockMvc.perform(put("/api/commerce/proposals/{id}/status", proposalId)
                        .with(auth(owner)).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"status\":\"OWNER_ACCEPTED\"}"))
                .andExpect(status().isConflict());
        talentDb.update("update talent_applications set curated=true where id=?",recommendedTeam.getId());
        mockMvc.perform(put("/api/commerce/proposals/{id}/status", proposalId)
                        .with(auth(owner))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                { "status": "OWNER_ACCEPTED" }
                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("OWNER_ACCEPTED"));

        mockMvc.perform(get("/api/notifications").with(auth(teamManager)).param("status", "UNREAD"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[?(@.type == 'PROPOSAL_STATUS_CHANGED')]", hasSize(greaterThan(0))));

        MvcResult contractResult = mockMvc.perform(post("/api/commerce/proposals/{id}/contract", proposalId)
                        .with(auth(owner))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "workspaceId": "%s",
                                  "title": "Inventory OS launch delivery agreement",
                                  "terms": "Milestones require evidence-backed owner acceptance before payment release.",
                                  "effectiveOn": "2026-05-15",
                                  "status": "SENT"
                                }
                                """.formatted(workspaceId)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("SENT"))
                .andReturn();
        UUID contractId = readId(contractResult);

        String signaturePayload = """
                {
                  "provider": "mock-sign",
                  "eventId": "sig-event-001",
                  "eventType": "contract.completed",
                  "contractId": "%s",
                  "contractStatus": "SIGNED"
                }
                """.formatted(contractId);
        mockMvc.perform(post("/api/integrations/signatures/webhook")
                        .contentType(MediaType.APPLICATION_JSON)
                        .header("X-ProdUS-Signature", hmac(signaturePayload, "test-signature-webhook-secret"))
                        .content(signaturePayload))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.processed").value(true))
                .andExpect(jsonPath("$.contractAgreement.status").value("SIGNED"))
                .andExpect(jsonPath("$.contractAgreement.signedAt").exists());

        MvcResult invoiceResult = mockMvc.perform(post("/api/commerce/contracts/{id}/invoices", contractId)
                        .with(auth(teamManager))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "invoiceNumber": "INV-MOCK-001",
                                  "description": "Launch readiness kickoff invoice",
                                  "amountCents": 625000,
                                  "currency": "USD",
                                  "dueDate": "2026-05-22",
                                  "status": "ISSUED"
                                }
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("ISSUED"))
                .andReturn();
        UUID invoiceId = readId(invoiceResult);

        mockMvc.perform(get("/api/commerce/invoices").with(auth(owner)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(1)))
                .andExpect(jsonPath("$[0].invoiceNumber").value("INV-MOCK-001"));

        String paymentPayload = """
                {
                  "provider": "mock-pay",
                  "eventId": "pay-event-001",
                  "eventType": "invoice.payment_succeeded",
                  "invoiceNumber": "INV-MOCK-001",
                  "amountCents": 625000,
                  "currency": "USD",
                  "invoiceStatus": "PAID"
                }
                """;
        mockMvc.perform(post("/api/integrations/payments/webhook")
                        .contentType(MediaType.APPLICATION_JSON)
                        .header("X-ProdUS-Signature", "sha256=bad")
                        .content(paymentPayload))
                .andExpect(status().isUnauthorized());

        mockMvc.perform(post("/api/integrations/payments/webhook")
                        .contentType(MediaType.APPLICATION_JSON)
                        .header("X-ProdUS-Signature", hmac(paymentPayload, "test-payment-webhook-secret"))
                        .content(paymentPayload))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.processed").value(true))
                .andExpect(jsonPath("$.invoice.status").value("PAID"));

        mockMvc.perform(get("/api/notifications/summary").with(auth(teamManager)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.unreadCount").value(greaterThan(0)))
                .andExpect(jsonPath("$.latest", hasSize(greaterThan(0))));

        mockMvc.perform(post("/api/integrations/payments/webhook")
                        .contentType(MediaType.APPLICATION_JSON)
                        .header("X-ProdUS-Signature", hmac(paymentPayload, "test-payment-webhook-secret"))
                        .content(paymentPayload))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.processed").value(true))
                .andExpect(jsonPath("$.eventId").value("pay-event-001"));

        MvcResult supportSubscriptionResult = mockMvc.perform(post("/api/commerce/workspaces/{id}/support-subscriptions", workspaceId)
                        .with(auth(owner))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "teamId": "%s",
                                  "planName": "Launch monitoring support",
                                  "sla": "Two business day response and monthly health report.",
                                  "monthlyAmountCents": 199000,
                                  "currency": "USD",
                                  "startsOn": "2026-06-01",
                                  "renewsOn": "2026-07-01",
                                  "status": "ACTIVE"
                                }
                                """.formatted(recommendedTeam.getId())))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("ACTIVE"))
                .andReturn();
        UUID supportSubscriptionId = readId(supportSubscriptionResult);

        MvcResult supportRequestResult = mockMvc.perform(post("/api/commerce/workspaces/{id}/support-requests", workspaceId)
                        .with(auth(owner))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "supportSubscriptionId": "%s",
                                  "title": "Monitor launch week errors",
                                  "description": "Track post-launch failures and prepare owner report.",
                                  "priority": "HIGH",
                                  "dueOn": "2026-06-07"
                                }
                                """.formatted(supportSubscriptionId)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("OPEN"))
                .andExpect(jsonPath("$.priority").value("HIGH"))
                .andExpect(jsonPath("$.team.name").value("Launch Operations Team"))
                .andReturn();
        UUID supportRequestId = readId(supportRequestResult);

        mockMvc.perform(get("/api/commerce/workspaces/{id}/support-requests", workspaceId).with(auth(teamManager)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(1)))
                .andExpect(jsonPath("$[0].title").value("Monitor launch week errors"));

        mockMvc.perform(put("/api/commerce/support-requests/{id}/status", supportRequestId)
                        .with(auth(teamManager))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "status": "IN_PROGRESS",
                                  "resolution": "Launch week monitoring started."
                                }
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("IN_PROGRESS"));

        mockMvc.perform(get("/api/notifications").with(auth(owner)).param("status", "UNREAD"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[?(@.type == 'SUPPORT_REQUEST_UPDATED')]", hasSize(greaterThan(0))));

        String overdueDate = LocalDate.now().minusDays(1).toString();
        mockMvc.perform(post("/api/commerce/workspaces/{id}/support-requests", workspaceId)
                        .with(auth(owner))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "supportSubscriptionId": "%s",
                                  "title": "Escalate missed launch report",
                                  "description": "The weekly owner report is past the response due date.",
                                  "priority": "URGENT",
                                  "dueOn": "%s"
                                }
                                """.formatted(supportSubscriptionId, overdueDate)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.slaStatus").value("OVERDUE"))
                .andExpect(jsonPath("$.escalationCount").value(0));

        mockMvc.perform(post("/api/commerce/support-requests/sla/run").with(auth(owner)))
                .andExpect(status().isForbidden());

        mockMvc.perform(post("/api/commerce/support-requests/sla/run").with(auth(admin)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.scannedCount").value(greaterThan(0)))
                .andExpect(jsonPath("$.escalatedCount").value(greaterThan(0)))
                .andExpect(jsonPath("$.updatedCount").value(greaterThan(0)));

        mockMvc.perform(get("/api/commerce/workspaces/{id}/support-requests", workspaceId).with(auth(teamManager)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[?(@.title == 'Escalate missed launch report' && @.slaStatus == 'ESCALATED')]", hasSize(1)))
                .andExpect(jsonPath("$[?(@.title == 'Escalate missed launch report' && @.escalationCount == 1)]", hasSize(1)));

        mockMvc.perform(get("/api/notifications").with(auth(teamManager)).param("status", "UNREAD"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[?(@.type == 'SUPPORT_REQUEST_SLA_ESCALATED')]", hasSize(greaterThan(0))));

        mockMvc.perform(post("/api/notifications/deliveries/dispatch").with(auth(owner)))
                .andExpect(status().isForbidden());

        mockMvc.perform(post("/api/notifications/deliveries/dispatch").with(auth(admin)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.scannedCount").value(greaterThan(0)))
                .andExpect(jsonPath("$.sentCount").value(greaterThan(0)));

        mockMvc.perform(get("/api/notifications/deliveries/config").with(auth(admin)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.emailProvider").value("audit-log"))
                .andExpect(jsonPath("$.emailProviderConfigured").value(true))
                .andExpect(jsonPath("$.pushEnabled").value(false));

        mockMvc.perform(get("/api/notifications/deliveries").with(auth(admin)).param("status", "SENT"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[?(@.channel == 'EMAIL' && @.status == 'SENT')]", hasSize(greaterThan(0))))
                .andExpect(jsonPath("$[?(@.provider == 'audit-log')]", hasSize(greaterThan(0))));

        mockMvc.perform(put("/api/notifications/read-all").with(auth(owner)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.unreadCount").value(0));

        mockMvc.perform(post("/api/commerce/teams/{id}/reputation", recommendedTeam.getId())
                        .with(auth(owner))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "workspaceId": "%s",
                                  "eventType": "WORKSPACE_REVIEW",
                                  "rating": 5,
                                  "notes": "Evidence was structured and owner-ready."
                                }
                                """.formatted(workspaceId)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.verified").value(true))
                .andExpect(jsonPath("$.rating").value(5));

        mockMvc.perform(get("/api/commerce/teams/{id}/reputation", recommendedTeam.getId()).with(auth(teamManager)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(1)));

        MvcResult disputeResult = mockMvc.perform(post("/api/commerce/workspaces/{id}/disputes", workspaceId)
                        .with(auth(owner))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "teamId": "%s",
                                  "title": "Milestone evidence needs review",
                                  "description": "Owner needs clearer acceptance evidence before release.",
                                  "severity": "HIGH",
                                  "responseDueOn": "2026-05-25"
                                }
                                """.formatted(recommendedTeam.getId())))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("OPEN"))
                .andExpect(jsonPath("$.severity").value("HIGH"))
                .andReturn();
        UUID disputeId = readId(disputeResult);

        MockMultipartFile disputeEvidence = new MockMultipartFile(
                "file",
                "dispute-response.txt",
                "text/plain",
                "Team response evidence for the dispute review".getBytes(StandardCharsets.UTF_8)
        );
        mockMvc.perform(multipart("/api/attachments")
                        .file(disputeEvidence)
                        .param("scopeType", "DISPUTE")
                        .param("scopeId", disputeId.toString())
                        .param("label", "Team response")
                        .with(auth(teamManager)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.scopeType").value("DISPUTE"))
                .andExpect(jsonPath("$.fileName").value("dispute-response.txt"))
                .andExpect(jsonPath("$.uploadedBy.email").value(teamManager.getEmail()));

        mockMvc.perform(get("/api/commerce/workspaces/{id}/disputes", workspaceId).with(auth(teamManager)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(1)));

        mockMvc.perform(put("/api/commerce/disputes/{id}/status", disputeId)
                        .with(auth(teamManager))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "status": "RESOLVED",
                                  "resolution": "Team attached clearer evidence and owner accepted the remediation path."
                                }
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("RESOLVED"))
                .andExpect(jsonPath("$.resolution").value(containsString("owner accepted")));

        mockMvc.perform(post("/api/workspaces/{id}/participants", workspaceId)
                        .with(auth(owner))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "email": "%s",
                                  "role": "SPECIALIST"
                                }
                                """.formatted(specialist.getEmail())))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.user.email").value(specialist.getEmail()))
                .andExpect(jsonPath("$.role").value("SPECIALIST"));

        mockMvc.perform(get("/api/workspaces/{id}", workspaceId).with(auth(specialist)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.name").value("Inventory OS launch workspace"));

        MvcResult milestonesResult = mockMvc.perform(get("/api/workspaces/{id}/milestones", workspaceId).with(auth(owner)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(2)))
                .andExpect(jsonPath("$[0].title").value("Launch Readiness"))
                .andReturn();
        UUID milestoneId = UUID.fromString(objectMapper.readTree(milestonesResult.getResponse().getContentAsString()).get(0).get("id").asText());

        MvcResult criteriaResult = mockMvc.perform(post("/api/productization-engine/milestones/{id}/criteria/generate", milestoneId)
                        .with(auth(owner))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(greaterThan(0))))
                .andExpect(jsonPath("$[0].evidenceRequirements", hasSize(greaterThan(0))))
                .andReturn();
        JsonNode criteriaNode = objectMapper.readTree(criteriaResult.getResponse().getContentAsString());
        UUID criterionId = UUID.fromString(criteriaNode.get(0).get("id").asText());
        UUID evidenceRequirementId = UUID.fromString(criteriaNode.get(0).get("evidenceRequirements").get(0).get("id").asText());

        mockMvc.perform(post("/api/productization-engine/criteria/{id}/reviews", criterionId)
                        .with(auth(owner))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "decision": "APPROVE",
                                  "note": "Attempt approval before evidence is attached."
                                }
                                """))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.detail").value(containsString("Required evidence")));

        mockMvc.perform(put("/api/productization-engine/evidence-requirements/{id}", evidenceRequirementId)
                        .with(auth(owner))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "status": "VERIFIED",
                                  "evidenceReference": "workspace://launch-readiness/evidence-pack"
                                }
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("VERIFIED"));

        mockMvc.perform(post("/api/productization-engine/criteria/{id}/checks", criterionId)
                        .with(auth(owner))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "checkType": "manual-evidence-review",
                                  "provider": "ProdUS Workspace",
                                  "status": "PASSED",
                                  "summary": "Evidence reviewed and accepted."
                                }
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("PASSED"));

        mockMvc.perform(post("/api/productization-engine/criteria/{id}/reviews", criterionId)
                        .with(auth(owner))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "decision": "APPROVE",
                                  "note": "Evidence is complete for this criterion."
                                }
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.decision").value("APPROVE"));

        mockMvc.perform(post("/api/productization-engine/workspaces/{id}/handoff", workspaceId)
                        .with(auth(owner))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "title": "Inventory OS owner handoff",
                                  "runbook": "Release notes, rollback path, monitoring ownership, and support contacts.",
                                  "accessChecklist": "Repository, deployment, database, and monitoring access reviewed.",
                                  "knownIssues": "No critical launch blockers remain for the accepted milestone.",
                                  "supportScope": "Launch monitoring and incident response.",
                                  "status": "READY_FOR_OWNER"
                                }
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("READY_FOR_OWNER"));

        mockMvc.perform(post("/api/productization-engine/workspaces/{id}/health-reviews", workspaceId)
                        .with(auth(owner))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "healthScore": 84,
                                  "summary": "Launch workspace is healthy with one accepted criterion and active evidence trail.",
                                  "risks": "Monitor support SLA during launch week.",
                                  "actions": "Prepare support handoff.",
                                  "status": "PUBLISHED"
                                }
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.healthScore").value(84))
                .andExpect(jsonPath("$.status").value("PUBLISHED"));

        MvcResult integrationResult = mockMvc.perform(post("/api/productization-engine/workspaces/{id}/integrations", workspaceId)
                        .with(auth(owner))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "providerType": "GITHUB",
                                  "name": "Inventory OS repository",
                                  "externalRef": "github://produs/inventory-os",
                                  "scopedAccessNote": "Read-only launch evidence checks.",
                                  "status": "CONFIGURED"
                                }
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("CONFIGURED"))
                .andReturn();
        UUID integrationId = readId(integrationResult);

        mockMvc.perform(post("/api/productization-engine/integrations/{id}/signals", integrationId)
                        .with(auth(owner))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "milestoneId": "%s",
                                  "criterionId": "%s",
                                  "signalType": "repository-readiness",
                                  "status": "PASSED",
                                  "summary": "Repository checks are linked to launch acceptance.",
                                  "evidencePayload": "{\\"branch\\":\\"main\\",\\"checks\\":\\"passed\\"}"
                                }
                                """.formatted(milestoneId, criterionId)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("PASSED"));

        mockMvc.perform(get("/api/productization-engine/workspaces/{id}/governance", workspaceId).with(auth(owner)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.criteria", hasSize(greaterThan(0))))
                .andExpect(jsonPath("$.automatedChecks", hasSize(greaterThan(0))))
                .andExpect(jsonPath("$.handoffs", hasSize(1)))
                .andExpect(jsonPath("$.healthReviews", hasSize(1)))
                .andExpect(jsonPath("$.integrations", hasSize(1)))
                .andExpect(jsonPath("$.integrations[0].signals", hasSize(1)));

        mockMvc.perform(get("/api/productization-engine/workspaces/{id}/launch-readiness-report/latest", workspaceId).with(auth(owner)))
                .andExpect(status().isNoContent());

        mockMvc.perform(post("/api/productization-engine/workspaces/{id}/launch-readiness-report", workspaceId)
                        .with(auth(owner))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "focus": "Prepare the owner for a controlled customer pilot."
                                }
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.title").value(containsString("launch readiness report")))
                .andExpect(jsonPath("$.shipConfidenceScore").isNumber())
                .andExpect(jsonPath("$.selectedServices", hasSize(greaterThan(0))))
                .andExpect(jsonPath("$.proofCollected", hasSize(greaterThan(0))))
                .andExpect(jsonPath("$.nextOwnerDecision").isString());

        mockMvc.perform(get("/api/productization-engine/workspaces/{id}/launch-readiness-report/latest", workspaceId).with(auth(owner)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.reportVersion").value(1))
                .andExpect(jsonPath("$.workspaceId").value(workspaceId.toString()));

        mockMvc.perform(get("/api/productization-engine/products/{id}/launch-readiness-report/latest", productId).with(auth(owner)))
                .andExpect(status().isNoContent());
        for (String report : List.of("products/" + productId, "workspaces/" + workspaceId)) {
            String url = "/api/productization-engine/" + report + "/launch-readiness-report";
            mockMvc.perform(get(url + "/latest").with(auth(anotherOwner))).andExpect(status().isForbidden());
            mockMvc.perform(post(url).with(auth(anotherOwner)).contentType(MediaType.APPLICATION_JSON).content("{}"))
                    .andExpect(status().isForbidden());
        }
        mockMvc.perform(post("/api/productization-engine/products/{id}/launch-readiness-report", productId)
                        .with(auth(owner)).contentType(MediaType.APPLICATION_JSON).content("{}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.workspaceId").doesNotExist())
                .andExpect(jsonPath("$.statusLabel").value("Launch readiness not assessed"));
        mockMvc.perform(get("/api/productization-engine/products/{id}/launch-readiness-report/latest", productId).with(auth(owner)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.workspaceId").doesNotExist());

        assertShareSnapshots(productId, workspaceId, owner, anotherOwner);

        mockMvc.perform(get("/api/admin/audit-events").with(auth(admin)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[?(@.action == 'CREATE_DIAGNOSIS')]", hasSize(greaterThan(0))))
                .andExpect(jsonPath("$[?(@.action == 'GENERATE_WORKSPACE_LAUNCH_READINESS_REPORT')]", hasSize(greaterThan(0))))
                .andExpect(jsonPath("$[?(@.action == 'CREATE_INTEGRATION_SIGNAL')]", hasSize(greaterThan(0))));

        mockMvc.perform(post("/api/workspaces/{id}/milestones", workspaceId)
                        .with(auth(specialist))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "title": "Specialist milestone should be blocked",
                                  "status": "PLANNED"
                                }
                                """))
                .andExpect(status().isForbidden());

        MvcResult deliverableResult = mockMvc.perform(post("/api/workspaces/milestones/{id}/deliverables", milestoneId)
                        .with(auth(specialist))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "title": "Launch readiness evidence pack",
                                  "evidence": "Mock evidence record for owner acceptance",
                                  "status": "SUBMITTED"
                                }
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("SUBMITTED"))
                .andReturn();
        UUID deliverableId = readId(deliverableResult);

        MockMultipartFile deliverableEvidence = new MockMultipartFile(
                "file",
                "launch-evidence.txt",
                "text/plain",
                "Launch readiness evidence pack contents".getBytes(StandardCharsets.UTF_8)
        );
        MvcResult attachmentResult = mockMvc.perform(multipart("/api/attachments")
                        .file(deliverableEvidence)
                        .param("scopeType", "DELIVERABLE")
                        .param("scopeId", deliverableId.toString())
                        .param("label", "Acceptance proof")
                        .with(auth(specialist)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.scopeType").value("DELIVERABLE"))
                .andExpect(jsonPath("$.scopeId").value(deliverableId.toString()))
                .andExpect(jsonPath("$.fileName").value("launch-evidence.txt"))
                .andExpect(jsonPath("$.storageKey").doesNotExist())
                .andExpect(jsonPath("$.fileUrl").doesNotExist())
                .andReturn();
        UUID attachmentId = readId(attachmentResult);

        mockMvc.perform(get("/api/attachments")
                        .param("workspaceId", workspaceId.toString())
                        .with(auth(owner)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(2)));

        mockMvc.perform(get("/api/attachments/{id}/download-url", attachmentId).with(auth(owner)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.downloadUrl").value(containsString("https://storage.produs.test/signed/evidence/deliverable")))
                .andExpect(jsonPath("$.expiresInSeconds").value(900));

        mockMvc.perform(get("/api/attachments/{id}/download-url", attachmentId).with(auth(anotherOwner)))
                .andExpect(status().isForbidden());

        mockMvc.perform(get("/api/attachments")
                        .param("scopeType", "DELIVERABLE")
                        .param("scopeId", deliverableId.toString())
                        .with(auth(anotherOwner)))
                .andExpect(status().isForbidden());

        mockMvc.perform(delete("/api/attachments/{id}", attachmentId).with(auth(specialist)))
                .andExpect(status().isNoContent());

        mockMvc.perform(get("/api/attachments")
                        .param("workspaceId", workspaceId.toString())
                        .with(auth(owner)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(1)));

        mockMvc.perform(get("/api/workspaces/milestones/{id}/deliverables", milestoneId).with(auth(owner)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(1)))
                .andExpect(jsonPath("$[0].title").value("Launch readiness evidence pack"));

        assertTeamVisibility(workspaceId, catalog, owner, admin, teamManager, anotherOwner);
    }

    private void assertShareSnapshots(UUID product, UUID workspace, User owner, User outsider) throws Exception {
        String path = "/api/products/" + product + "/share-links";
        String reports = "/api/productization-engine/products/" + product + "/launch-readiness-report/history";
        mockMvc.perform(get(reports).with(auth(owner))).andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(1))).andExpect(jsonPath("$[0].workspaceId").doesNotExist());
        var history = mockMvc.perform(get(reports).param("workspaceId", workspace.toString()).with(auth(owner)))
                .andExpect(status().isOk()).andExpect(jsonPath("$", hasSize(1)))
                .andExpect(jsonPath("$[0].workspaceId").value(workspace.toString())).andReturn();
        mockMvc.perform(get(reports).with(auth(outsider))).andExpect(status().isForbidden());
        String report = objectMapper.readTree(history.getResponse().getContentAsString()).get(0).get("id").asText();
        var request = objectMapper.createObjectNode().put("reportId", report).put("ownerNote", "For review only");
        request.putArray("visibleSections").add("EVIDENCE_SUMMARY").add("SELECTED_SERVICES")
                .add("TEAM_STATUS").add("FINDINGS_SUMMARY").add("LAUNCH_STATUS");
        mockMvc.perform(post(path + "/preview").with(auth(outsider)).contentType(MediaType.APPLICATION_JSON)
                .content(request.toString())).andExpect(status().isForbidden());
        var result = mockMvc.perform(post(path + "/preview").with(auth(owner)).contentType(MediaType.APPLICATION_JSON)
                .content(request.toString())).andExpect(status().isOk())
                .andExpect(jsonPath("$.page.source.id").value(report))
                .andExpect(jsonPath("$.page.findingsSummary.items", hasSize(0)))
                .andExpect(jsonPath("$.page.evidenceSummary.items", hasSize(0)))
                .andExpect(jsonPath("$.page.launchStatus.score").doesNotExist()).andReturn();
        var preview = objectMapper.readTree(result.getResponse().getContentAsString());
        mockMvc.perform(get(path).with(auth(owner))).andExpect(jsonPath("$", hasSize(0)));
        request.put("previewVersion", preview.get("version").asText());
        mockMvc.perform(post(path + "/snapshots").with(auth(owner)).contentType(MediaType.APPLICATION_JSON)
                .content(request.deepCopy().put("ownerNote","Changed").toString())).andExpect(status().isConflict());
        var created = mockMvc.perform(post(path + "/snapshots").with(auth(owner)).contentType(MediaType.APPLICATION_JSON)
                .content(request.toString())).andExpect(status().isOk()).andReturn();
        var data = objectMapper.readTree(created.getResponse().getContentAsString());
        String id = data.get("id").asText();
        String url = "/api/public/product-shares/" + data.get("token").asText();
        mockMvc.perform(get(path + "/" + id + "/preview").with(auth(owner))).andExpect(status().isOk());
        mockMvc.perform(get(path).with(auth(owner))).andExpect(jsonPath("$[0].accessCount").value(0));
        var original = profiles.findById(product).orElseThrow();
        String summary = original.getSummary();
        original.setSummary("New summary after sharing");
        profiles.save(original);
        mockMvc.perform(post(path + "/snapshots").with(auth(owner)).contentType(MediaType.APPLICATION_JSON)
                .content(request.toString())).andExpect(status().isConflict());
        var actual = mockMvc.perform(get(url)).andExpect(status().isOk()).andReturn();
        original.setSummary(summary);
        profiles.save(original);
        org.junit.jupiter.api.Assertions.assertEquals(preview.get("page"),
                objectMapper.readTree(actual.getResponse().getContentAsString()));
        mockMvc.perform(get(path).with(auth(owner))).andExpect(jsonPath("$[0].accessCount").value(1));
        mockMvc.perform(delete(path + "/" + id).with(auth(owner))).andExpect(status().isOk());
        mockMvc.perform(get(url)).andExpect(status().isNotFound());
        var internal = objectMapper.createObjectNode().put("audience", "INTERNAL_ONLY");
        var privatePreview = mockMvc.perform(post(path + "/preview").with(auth(owner))
                .contentType(MediaType.APPLICATION_JSON).content(internal.toString()))
                .andExpect(status().isOk()).andExpect(jsonPath("$.page.source").doesNotExist())
                .andExpect(jsonPath("$.page.launchStatus").doesNotExist()).andReturn();
        internal.put("previewVersion", objectMapper.readTree(privatePreview.getResponse().getContentAsString()).get("version").asText());
        var saved = mockMvc.perform(post(path + "/snapshots").with(auth(owner)).contentType(MediaType.APPLICATION_JSON)
                .content(internal.toString())).andExpect(status().isOk()).andReturn();
        var record = objectMapper.readTree(saved.getResponse().getContentAsString());
        mockMvc.perform(get("/api/public/product-shares/" + record.get("token").asText())).andExpect(status().isNotFound());
        mockMvc.perform(get(path + "/" + record.get("id").asText() + "/preview").with(auth(owner))).andExpect(status().isOk());
        var legacy = mockMvc.perform(post(path).with(auth(owner)).contentType(MediaType.APPLICATION_JSON)
                .content("{}")).andExpect(status().isOk()).andReturn();
        mockMvc.perform(get("/api/public/product-shares/" + objectMapper.readTree(legacy.getResponse().getContentAsString())
                .get("token").asText())).andExpect(status().isOk()).andExpect(jsonPath("$.frozen").value(false));
    }

    private void assertTeamVisibility(UUID workspaceId, PlatformCatalog catalog, User owner, User admin,
                                      User firstManager, User anotherOwner) throws Exception {
        User manager = saveUser("second-team@produs.test", User.UserRole.TEAM_MANAGER);
        User specialist = saveUser("second-specialist@produs.test", User.UserRole.SPECIALIST);
        Team other = saveRecommendedTeam(manager, catalog);
        TeamMember member = new TeamMember();
        member.setTeam(other);
        member.setUser(specialist);
        teamMemberRepository.save(member);
        String prefix = "/api/commerce/workspaces/" + workspaceId + "/";
        for (String section : List.of("support-requests", "disputes")) {
            String url = prefix + section;
            mockMvc.perform(get(url).with(auth(specialist))).andExpect(status().isForbidden());
            mockMvc.perform(post(url).with(auth(owner)).contentType(MediaType.APPLICATION_JSON)
                            .content("""
                                {"teamId":"%s","title":"Second team work","description":"Second team only."}
                                """.formatted(other.getId())))
                    .andExpect(status().isOk());
            for (User viewer : List.of(owner, admin)) {
                mockMvc.perform(get(url).with(auth(viewer))).andExpect(status().isOk())
                        .andExpect(jsonPath("$", hasSize(section.equals("disputes") ? 2 : 3)));
            }
            for (User viewer : List.of(manager, specialist)) {
                mockMvc.perform(get(url).with(auth(viewer))).andExpect(status().isOk())
                        .andExpect(jsonPath("$", hasSize(1)))
                        .andExpect(jsonPath("$[0].title").value("Second team work"));
            }
            mockMvc.perform(get(url).with(auth(firstManager))).andExpect(status().isOk())
                    .andExpect(jsonPath("$", hasSize(section.equals("disputes") ? 1 : 2)));
            mockMvc.perform(get(url).with(auth(anotherOwner))).andExpect(status().isForbidden());
        }
        member.setActive(false);
        teamMemberRepository.save(member);
        for (String section : List.of("support-requests", "disputes")) {
            mockMvc.perform(get(prefix + section).with(auth(specialist))).andExpect(status().isForbidden());
        }
    }

    private JsonNode analyzeAiProject(User owner) throws Exception {
        MockMultipartFile brief = new MockMultipartFile(
                "files",
                "product-readiness.md",
                "text/markdown",
                "Owner wants a production readiness diagnosis, service recommendations, and scanner setup.".getBytes(StandardCharsets.UTF_8)
        );

        MvcResult analysisResult = mockMvc.perform(multipart("/api/products/ai-assisted/analyze")
                        .file(brief)
                        .param("ownerMessage", "Create a productization workspace for a prototype that needs production readiness.")
                        .param("businessStage", "PROTOTYPE")
                        .param("techStack", "Next.js, Spring Boot, PostgreSQL")
                        .param("repositoryUrl", "https://github.com/example/prototype")
                        .param("aiSharedFileIndexes", "0")
                        .with(auth(owner)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.intent.status").value("READY_FOR_ACTION"))
                .andExpect(jsonPath("$.runtimeActionPayload.creationIntentId").exists())
                .andReturn();

        return objectMapper.readTree(analysisResult.getResponse().getContentAsString());
    }

    private User saveUser(String email, User.UserRole role) {
        User user = new User();
        user.setEmail(email);
        user.setFirstName("Mock");
        user.setLastName("User");
        user.setRole(role);
        user.setSupabaseId("mock-" + email);
        return userRepository.save(user);
    }

    private PlatformCatalog saveCatalog() {
        ServiceCategory category = new ServiceCategory();
        category.setName("Product Operations");
        category.setSlug("product-operations");
        category.setDescription("Production launch and operating model services");
        category = categoryRepository.save(category);

        ServiceModule launchReadiness = new ServiceModule();
        launchReadiness.setCategory(category);
        launchReadiness.setName("Launch Readiness");
        launchReadiness.setSlug("launch-readiness-" + UUID.randomUUID());
        launchReadiness.setDescription("Owner-ready launch planning, milestones, and evidence");
        launchReadiness.setExpectedDeliverables("Launch plan, risk register, release milestones");
        launchReadiness.setAcceptanceCriteria("Owner can approve launch readiness evidence");
        launchReadiness.setRequiredEvidenceTypes("Owner evidence pack");
        launchReadiness = moduleRepository.save(launchReadiness);

        ServiceModule securityReview = new ServiceModule();
        securityReview.setCategory(category);
        securityReview.setName("Security Review");
        securityReview.setSlug("security-review-" + UUID.randomUUID());
        securityReview.setDescription("Security readiness check before production launch");
        securityReview.setExpectedDeliverables("Security notes and remediation decisions");
        securityReview.setAcceptanceCriteria("Critical launch risks are documented");
        securityReview.setRequiredEvidenceTypes("Security review notes");
        securityReview = moduleRepository.save(securityReview);

        ServiceDependency dependency = new ServiceDependency();
        dependency.setSourceModule(launchReadiness);
        dependency.setDependsOnModule(securityReview);
        dependency.setReason("Launch readiness requires security review evidence");
        dependency.setRequired(true);
        dependencyRepository.save(dependency);

        return new PlatformCatalog(category, launchReadiness, securityReview);
    }

    private PackageTemplate savePackageTemplate(PlatformCatalog catalog) {
        PackageTemplate template = new PackageTemplate();
        template.setName("Launch Governance Template");
        template.setSlug("launch-governance-template-" + UUID.randomUUID());
        template.setDescription("Launch readiness and security review as one governed service plan.");
        template.setOutcomeSummary("Create a dependency-complete launch governance plan with human review evidence.");
        template.setTargetProductStage("PROTOTYPE");
        template.setTimelineRange("2-4 weeks");
        template.setBudgetRange("$15K-$45K");
        template.setSortOrder(1);
        template = packageTemplateRepository.save(template);

        savePackageTemplateModule(template, catalog.launchReadiness(), 1, "Launch scope", "Owner-selected launch planning service.");
        savePackageTemplateModule(template, catalog.securityReview(), 2, "Security proof", "Required security evidence for launch readiness.");
        return template;
    }

    private void savePackageTemplateModule(PackageTemplate template, ServiceModule module, int order, String phase, String rationale) {
        PackageTemplateModule templateModule = new PackageTemplateModule();
        templateModule.setTemplate(template);
        templateModule.setServiceModule(module);
        templateModule.setSequenceOrder(order);
        templateModule.setPhaseName(phase);
        templateModule.setRationale(rationale);
        packageTemplateModuleRepository.save(templateModule);
    }

    private Team saveRecommendedTeam(User teamManager, PlatformCatalog catalog) {
        Team team = new Team();
        team.setManager(teamManager);
        team.setName("Launch Operations Team");
        team.setDescription("Specialist launch readiness and security review delivery team");
        team.setTimezone("America/New_York");
        team.setCapabilitiesSummary("Launch readiness, security review, milestone governance");
        team.setTypicalProjectSize("2-6 weeks");
        team.setVerificationStatus(Team.VerificationStatus.OPERATIONS_READY);
        team = teamRepository.save(team);

        TeamCapability capability = new TeamCapability();
        capability.setTeam(team);
        capability.setServiceCategory(catalog.category());
        capability.setServiceModule(catalog.launchReadiness());
        capability.setNotes("Delivered launch readiness operating packs and owner review cycles.");
        capabilityRepository.save(capability);
        return team;
    }

    private UUID readId(MvcResult result) throws Exception {
        JsonNode node = objectMapper.readTree(result.getResponse().getContentAsString());
        return UUID.fromString(node.get("id").asText());
    }

    private String hmac(String payload, String secret) throws Exception {
        Mac mac = Mac.getInstance("HmacSHA256");
        mac.init(new SecretKeySpec(secret.getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
        return "sha256=" + HexFormat.of().formatHex(mac.doFinal(payload.getBytes(StandardCharsets.UTF_8)));
    }

    private RequestPostProcessor auth(User user) {
        UsernamePasswordAuthenticationToken authenticationToken = new UsernamePasswordAuthenticationToken(
                user,
                null,
                List.of(new SimpleGrantedAuthority("ROLE_" + user.getRole().name()))
        );
        return authentication(authenticationToken);
    }

    private record PlatformCatalog(ServiceCategory category, ServiceModule launchReadiness, ServiceModule securityReview) {}
}
