package com.produs.journey;

import com.produs.entity.User;
import com.produs.service.MockUserService;
import com.produs.service.S3Service;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfSystemProperty;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.test.context.ActiveProfiles;

import java.nio.file.Path;
import java.util.List;
import java.util.concurrent.TimeUnit;

import static com.produs.journey.JourneyData.*;
import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.*;

/** Opt in with an empty loopback PostgreSQL database and a running local frontend. */
@EnabledIfSystemProperty(named="produs.local.browser",matches="true")
@SpringBootTest(webEnvironment=SpringBootTest.WebEnvironment.RANDOM_PORT, properties={
    "server.address=127.0.0.1","app.mock-auth.allowed-profiles=test","app.scanner.worker-enabled=false",
    "spring.datasource.url=jdbc:postgresql://127.0.0.1:${produs.test.port:55587}/${produs.test.db:founder_journey}",
    "spring.datasource.username=produs_local", "spring.datasource.driver-class-name=org.postgresql.Driver",
    "spring.jpa.hibernate.ddl-auto=validate","spring.jpa.properties.hibernate.dialect=org.hibernate.dialect.PostgreSQLDialect",
    "spring.liquibase.enabled=true","spring.liquibase.change-log=classpath:db/changelog/db.changelog-master.yaml",
    "produs.journey.enabled=true","produs.journey.drafts=true","produs.journey.execution=true",
    "produs.journey.help=true","produs.journey.max-daily-starts=3","produs.journey.release=offline",
    "produs.journey.assessment=true","produs.journey.task-hash=offline"})
@ActiveProfiles("test")
class PersistentJourneyBrowserTest extends com.produs.review.LocalRepositoryFixture {
    @Autowired com.produs.scanner.ScannerRiskThreadRepository risks;
    @Autowired com.produs.product.ProductProfileRepository products;
    @Autowired com.produs.catalog.ServiceModuleRepository services;
    @Autowired com.produs.experts.ExpertProfileRepository experts;
    @Autowired JourneyController journal;
    @Autowired org.springframework.jdbc.core.JdbcTemplate db;
    @LocalServerPort int port;
    @Autowired MockUserService login;
    @MockBean S3Service storage;
    @MockBean JourneyRuntime runtime;

    @Test void founderAndSpecialist() throws Exception {
        if (Boolean.getBoolean("produs.test.upgrade")) {
            var localOwner = login.getAuthenticatedUser((String) login.quickLogin(User.UserRole.PRODUCT_OWNER).get("token"));
            var saved = products.findByOwnerIdOrderByCreatedAtDesc(localOwner.getId()).getFirst();
            assertThat(journal.home(localOwner,saved.getId()).at("/briefs/0/state").asText()).isEqualTo("agreed");
            assertThat(risks.findByProductProfileIdOrderBySeverityDescUpdatedAtDesc(saved.getId())).hasSize(1);
            verify(runtime,never()).execute(any(),any(),any());
            return;
        }
        localRepository();
        var builder = new ProcessBuilder("node","scripts/persistent-journey.cjs",String.valueOf(port))
                .directory(Path.of("../frontend").toFile()).redirectError(ProcessBuilder.Redirect.INHERIT);
        for (var role : List.of(User.UserRole.PRODUCT_OWNER, User.UserRole.SPECIALIST, User.UserRole.ADVISOR, User.UserRole.ADMIN)) {
            var session = login.quickLogin(role);
            String token = (String)session.get("token");
            var user = login.getAuthenticatedUser(token);
            if (role==User.UserRole.SPECIALIST) {
                var person=experts.findByUserId(user.getId()).orElseGet(com.produs.experts.ExpertProfile::new);
                person.setUser(user);
                person.setDisplayName("Maya Bell");
                var service=services.findByActiveTrueAndVisibleTrueOrderBySortOrderAscNameAsc().getFirst();
                com.produs.talent.TalentFixture.vetted(db,user.getId(),experts.saveAndFlush(person).getId(),false,service.getId());
            }
            builder.environment().put(role.name(), obj("user",obj("firstName", user.getFirstName(),
                    "lastName",user.getLastName(),"email",user.getEmail(),"role",role),
                    "token",token,"id",user.getId()).toString());
        }
        when(runtime.ready()).thenReturn(true);
        when(runtime.execute(eq("journey-assess"),any(),any())).thenAnswer(a -> {
            var input = a.<com.fasterxml.jackson.databind.node.ObjectNode>getArgument(1);
            assertThat(input.path("topic").asText()).isEqualTo("alternative");
            assertThat(input.path("facts")).hasSize(1);
            assertThat(input.at("/facts/0/text").asText()).contains("payment links");
            return obj("status","draft","output",obj("topic","alternative","nextAction","request-evidence",
                    "why","Payment links already collect deposits. Switching costs are unknown.",
                    "suggestedOutcome","Ask how long reconciliation takes.","unknowns",List.of("Time saved"),
                    "evidenceRefs",input.path("facts").findValuesAsText("ref")));
        });
        runBrowser(builder);
        verify(runtime,times(1)).execute(any(),any(),any());

        var owner=login.getAuthenticatedUser((String)login.quickLogin(User.UserRole.PRODUCT_OWNER).get("token"));
        var product=products.findByOwnerIdOrderByCreatedAtDesc(owner.getId()).getFirst();
        assertThat(journal.home(owner,product.getId()).path("briefs").get(0).path("state").asText()).isEqualTo("agreed");
        var target=services.findAll().stream().filter(m -> m.getName().equals("Performance audit")).findFirst().orElseThrow();
        var risk=new com.produs.scanner.ScannerRiskThread();
        risk.setProductProfile(product);
        risk.setTitle("Booking confirmation times out");
        risk.setDescription("Bookings take too long at peak times.");
        risk.setSourceTool("Local example");
        risk.setSourceRuleId("booking-time");
        risk.setFingerprint(java.util.UUID.randomUUID().toString());
        risk.setRecommendedModule(target);
        risk.setSeverity(com.produs.scanner.NormalizedFinding.FindingSeverity.HIGH);
        risk.setCurrentState(com.produs.scanner.ScannerRiskThread.RiskState.NEW);
        risk.setBusinessRisk("Lost deposits");
        risk.setAffectedComponent("Booking confirmation");
        risk.setEvidenceRequired("Confirm peak response times.");
        risk.setReadinessArea("Performance");
        risks.saveAndFlush(risk);
        builder.environment().put("DELIVERY",obj("product",product.getId(),"finding",risk.getId(),
                "service",target.getId()).toString());
        runBrowser(builder);
        verify(runtime,times(1)).execute(any(),any(),any());
        var changed=risks.findById(risk.getId()).orElseThrow();
        changed.setTitle("Changed booking timeout");
        risks.saveAndFlush(changed);
        var updated=journal.home(owner,product.getId());
        assertThat(updated.at("/safeSummary/outcome").asText()).isEqualTo("revisit");
        assertThat(updated.at("/recovery/confirmed").asBoolean()).isTrue();
        assertThat(updated.path("safeSummary").has("releaseScope")).isFalse();
        // Simulate revoked access on this disposable product, not a live GitHub request.
        assertThat(db.update("update scan_sources set authorization_status='REVOKED' where id in " +
                "(select source_id from connected_review_repositories where product_id=?)", product.getId())).isOne();
        var disconnected=journal.home(owner,product.getId());
        assertThat(disconnected.at("/recovery/confirmed").asBoolean()).isFalse();
        assertThat(disconnected.at("/releaseScope/revisions")).isEmpty();
        assertThat(disconnected.at("/safeSummary/outcome").asText()).isEqualTo("revisit");
    }

    private void runBrowser(ProcessBuilder builder) throws Exception {
        var process=builder.start();
        try {
            assertThat(process.waitFor(240,TimeUnit.SECONDS)).isTrue();
            assertThat(process.exitValue()).isZero();
            System.out.print(new String(process.getInputStream().readAllBytes(),java.nio.charset.StandardCharsets.UTF_8));
        } finally { if(process.isAlive())process.destroyForcibly(); }
    }
}
