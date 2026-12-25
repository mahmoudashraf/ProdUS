package com.produs.review;

import com.produs.entity.User;
import com.produs.product.ProductProfile;
import com.produs.product.ProductProfileRepository;
import com.produs.service.MockUserService;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfSystemProperty;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.jdbc.Sql;

import java.nio.file.Path;
import java.time.*;
import java.util.concurrent.*;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.*;

@EnabledIfSystemProperty(named = "studio.browser", matches = "true")
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT, properties = {
        "server.address=127.0.0.1", "app.mock-auth.allowed-profiles=test", "app.scanner.worker-enabled=false",
        "spring.datasource.url=jdbc:h2:mem:skillBrowser;DB_CLOSE_DELAY=-1;DB_CLOSE_ON_EXIT=FALSE",
        "produs.review.enabled=true", "produs.review.starts-enabled=true", "produs.review.delivery-enabled=false",
        "produs.review.binding-id=pilot", "produs.review.application-subject=produs-backend",
        "produs.review.runtime-origin=https://runtime.invalid", "produs.review.owner-enabled=true",
        "produs.review.connection-id=connection", "produs.review.specialist-id=repository-review",
        "produs.review.binding-revision=1", "produs.review.release-id=rel-test",
        "produs.review.issuer=test-issuer", "produs.review.audience=dep-test",
        "produs.review.deployment-id=dep-test", "produs.review.tenant-id=tenant", "produs.review.customer-id=customer",
        "produs.review.backend-api-key=test-application-backend-key-0000001",
        "produs.review.assertion-signing-key=test-application-backend-key-0000002",
        "produs.review.runtime-key-id=runtime", "produs.review.worker-key-id=worker",
        "produs.review.runtime-secret=" + ReviewIntegrationTest.RUNTIME,
        "produs.review.worker-secret=" + ReviewIntegrationTest.WORKER,
        "produs.review.mcp-key=" + ReviewIntegrationTest.MCP,
        "produs.review.pilot-id=repo", "produs.review.connected-repositories=true",
        "produs.review.skill-studio-enabled=true"
})
@ActiveProfiles("test")
@Sql({"/db/changelog/V035__loomai_review.sql", "/db/changelog/V036__owner_review_requests.sql",
        "/db/changelog/V037__review_pilot_budget.sql", "/db/changelog/V038__review_cli_turns.sql",
        "/db/changelog/V039__review_modes.sql", "/db/changelog/V040__review_evidence_reservation.sql",
        "/db/changelog/V041__connected_review_repositories.sql", "/db/changelog/V043__review_allowance.sql",
        "/db/changelog/V044__review_manager_instruction.sql", "/db/changelog/V045__review_areas.sql",
        "/db/changelog/V047__review_method.sql"})
class SkillStudioBrowserTest {
    @LocalServerPort int port;
    @Autowired JdbcTemplate db;
    @Autowired ReviewProperties config;
    @Autowired MockUserService login;
    @Autowired ProductProfileRepository products;
    @Autowired ConnectedRepositories connections;
    @MockBean ConnectedGitHub github;
    @MockBean ReviewRuntimeClient runtime;

    @Test void publishWhileOwnerIsOpen() throws Exception {
        ReviewSchema.engineeringAreas(db);
        StudioLibrary.seed(db);
        config.setDeliveryEnabled(true);
        var admin = (String) login.quickLogin(User.UserRole.ADMIN).get("token");
        var token = (String) login.quickLogin(User.UserRole.PRODUCT_OWNER).get("token");
        var owner = login.getAuthenticatedUser(token);
        var product = new ProductProfile();
        product.setName("Orders");
        product.setOwner(owner);
        products.save(product);
        when(github.resolve(any())).thenReturn(new ConnectedGitHub.Head("example/orders","main","a".repeat(40)));
        when(runtime.target()).thenReturn("test-target");
        var repo = connections.connect(owner.getId(), product.getId(), "https://github.com/example/orders", "main", true);
        var today = LocalDate.now(ZoneOffset.UTC).withDayOfMonth(1);
        db.update("""
                insert into review_allowances(owner_id,month_start,valid_from_utc,expires_at_utc,
                    monthly_starts,daily_starts,monthly_worker_micros,daily_worker_micros,approval_ref)
                values(?,?,?,?,1,1,900000,900000,'browser-fixture')
                """, owner.getId(),today,today.atStartOfDay(),today.plusMonths(1).atStartOfDay());
        db.update("""
                insert into review_pilot_budget(singleton,pilot_id,binding_id,ceiling_micros,source_scope_hash)
                values(1,'repo','pilot',900000,?)
                """, config.admissionScope(ReviewProperties.Mode.SOURCE));
        var builder = new ProcessBuilder("node", "scripts/skill-studio-browser.cjs", String.valueOf(port),
                product.getId().toString(), repo.id().toString()).directory(Path.of("../frontend").toFile())
                .redirectErrorStream(true);
        builder.environment().put("STUDIO_ADMIN",admin);
        builder.environment().put("STUDIO_OWNER",token);
        var heartbeats = Executors.newSingleThreadScheduledExecutor();
        var process = builder.start();
        try {
            heartbeats.scheduleWithFixedDelay(() -> {
                var now = System.currentTimeMillis();
                db.update("update review_pilot_budget set source_last_seen=?,studio_seen_at=?", now, now);
            }, 0, 5, TimeUnit.SECONDS);
            assertThat(process.waitFor(150,TimeUnit.SECONDS)).isTrue();
            assertThat(process.exitValue()).as(new String(process.getInputStream().readAllBytes())).isZero();
            verify(runtime, never()).start(any());
        } finally {
            heartbeats.shutdownNow();
            if (process.isAlive()) process.destroyForcibly();
        }
    }
}
