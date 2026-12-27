package com.produs.journey;

import com.produs.entity.User;
import com.produs.experts.*;
import com.produs.service.MockUserService;
import com.produs.service.S3Service;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfSystemProperty;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.jdbc.Sql;
import java.nio.file.Path;
import java.util.*;
import java.util.concurrent.TimeUnit;
import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.*;
import static com.produs.journey.JourneyData.*;

/** Explicit opt-in. Only the application shell and the AI provider are test doubles. */
@EnabledIfSystemProperty(named="journey.browser",matches="true")
@SpringBootTest(webEnvironment=SpringBootTest.WebEnvironment.RANDOM_PORT, properties={
    "server.address=127.0.0.1","app.mock-auth.allowed-profiles=test","app.scanner.worker-enabled=false",
    "spring.datasource.url=jdbc:h2:mem:journeyBrowser;DB_CLOSE_DELAY=-1;DB_CLOSE_ON_EXIT=FALSE",
    "produs.journey.enabled=true","produs.journey.drafts=true","produs.journey.execution=true",
    "produs.journey.help=true","produs.journey.max-daily-starts=3","produs.journey.release=offline",
    "produs.journey.task-hash=offline","produs.journey.assessment=true"})
@ActiveProfiles("test")
@Sql({"/db/changelog/V048__owner_journey.sql","/db/changelog/V061__expert_network.sql",
        "/db/changelog/V066__milestone_contributions.sql","/db/changelog/V071__team_coverage.sql"})
class JourneyBrowserTest {
    @LocalServerPort int port;
    @Autowired MockUserService login;
    @Autowired ExpertProfileRepository experts;
    @Autowired org.springframework.jdbc.core.JdbcTemplate db;
    @MockBean S3Service s3;
    @MockBean JourneyRuntime runtime;

    @Test void manualThenAssisted() throws Exception {
        var owner=(String)login.quickLogin(User.UserRole.PRODUCT_OWNER).get("token");
        var peer=(String)login.quickLogin(User.UserRole.SPECIALIST).get("token");
        var expert=new ExpertProfile();
        expert.setUser(login.getAuthenticatedUser(peer));
        expert.setDisplayName("Maya (test analyst)");
        experts.save(expert);
        com.produs.talent.TalentFixture.vetted(db,expert.getUser().getId(),expert.getId(),false,UUID.randomUUID());
        when(runtime.ready()).thenReturn(false);
        browser(owner,peer,"manual");
        verify(runtime,never()).execute(any(),any(),any());
        when(runtime.ready()).thenReturn(true);
        when(runtime.execute(eq("journey-assess"),any(),any())).thenAnswer(a->{
            assertThat(a.getArgument(1).toString()).contains("alternative","Studio uses a shared folder").doesNotContain("Restored one sample file");
            return obj("status","draft","output",obj("topic","alternative","nextAction","request-evidence","why","A shared folder is the current workaround",
                    "suggestedOutcome","Ask what would make a studio switch","unknowns",List.of("Repeat use"),"evidenceRefs",a.<com.fasterxml.jackson.databind.node.ObjectNode>getArgument(1).at("/facts").findValuesAsText("ref")));
        });
        browser(owner,peer,"assisted");
        verify(runtime,times(1)).execute(any(),any(),any());
    }

    private void browser(String owner,String peer,String mode) throws Exception {
        var builder=new ProcessBuilder("node","scripts/journey-browser.cjs",String.valueOf(port),mode)
                .directory(Path.of("../frontend").toFile()).inheritIO();
        builder.environment().put("JOURNEY_OWNER",owner);
        builder.environment().put("JOURNEY_PEER",peer);
        var process=builder.start();
        try{
            assertThat(process.waitFor(120,TimeUnit.SECONDS)).isTrue();
            assertThat(process.exitValue()).isZero();
        }finally{if(process.isAlive())process.destroyForcibly();}
    }
}
