package com.produs.journey;

import com.produs.catalog.*;
import com.produs.entity.User;
import com.produs.product.*;
import com.produs.review.ReviewObservation;
import com.produs.review.ReviewProperties;
import com.produs.scanner.*;
import com.produs.service.*;
import com.produs.workspace.WorkspaceController;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfSystemProperty;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.mock.mockito.*;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.test.context.ActiveProfiles;

import java.io.File;
import java.util.*;
import java.util.concurrent.TimeUnit;
import static com.produs.journey.JourneyData.*;
import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.*;

/** Opt-in, fresh local DB. Report and inference inputs are controlled; writes go through Spring. */
@EnabledIfSystemProperty(named="produs.local.browser",matches="true")
@SpringBootTest(webEnvironment=SpringBootTest.WebEnvironment.RANDOM_PORT, properties={
    "server.address=127.0.0.1","app.mock-auth.allowed-profiles=test","app.scanner.worker-enabled=false",
    "spring.datasource.url=jdbc:postgresql://127.0.0.1:${produs.test.port:55587}/${produs.test.db}",
    "spring.datasource.username=produs_local","spring.datasource.driver-class-name=org.postgresql.Driver",
    "spring.jpa.hibernate.ddl-auto=validate","spring.jpa.properties.hibernate.dialect=org.hibernate.dialect.PostgreSQLDialect",
    "spring.liquibase.enabled=true","spring.liquibase.change-log=classpath:db/changelog/db.changelog-master.yaml",
    "produs.journey.enabled=true","produs.journey.drafts=true","produs.journey.execution=true",
    "produs.journey.help=true","produs.journey.max-daily-starts=3","produs.journey.release=offline",
    "produs.journey.assessment=true","produs.journey.task-hash=offline"})
@ActiveProfiles("test")
class ReviewFlowBrowserTest {
    @LocalServerPort int port;
    @Autowired MockUserService login;
    @Autowired ProductProfileRepository products;
    @Autowired WorkspaceController workspace;
    @Autowired ScannerRiskThreadRepository risks;
    @Autowired ServiceModuleRepository services;
    @Autowired CatalogCoreSeedService catalog;
    @MockBean S3Service storage;
    @SpyBean ReviewProperties settings;
    @MockBean ReviewObservation observations;
    @MockBean JourneyRuntime runtime;

    @Test void savedReviewToDelivery() throws Exception {
        String token=(String)login.quickLogin(User.UserRole.PRODUCT_OWNER).get("token");
        var user=login.getAuthenticatedUser(token);
        var product=new ProductProfile();
        product.setOwner(user);
        product.setName("ProdUS Review");
        product.setRepositoryUrl("https://github.com/example/review");
        product.setSummary("Prepare shared reports for the first customer pilot.");
        products.saveAndFlush(product);
        var id=product.getId();
        catalog.seedCoreCatalog();
        var service=services.findBySlug("database-optimization").orElseThrow();
        var pilot=workspace.create(user,new WorkspaceController.WorkspaceRequest(null,id,"Pilot readiness",null));
        for(int i=0;i<9;i++){
            var risk=new ScannerRiskThread();
            risk.setProductProfile(product);
            risk.setTitle("Large source file: Report"+(i+1)+".java");
            risk.setSourceRuleId("large-source-file-v1");
            risk.setSourceTool("ProdUS source file sizes");
            risk.setDescription("Review the file before the next change.");
            risk.setFingerprint(UUID.randomUUID().toString());
            risk.setSeverity(NormalizedFinding.FindingSeverity.INFO);
            risk.setCurrentState(ScannerRiskThread.RiskState.NEW);
            risk.setAffectedComponent("Report"+(i+1)+".java");
            risk.setReadinessArea("Maintainability");
            risks.saveAndFlush(risk);
        }
        doReturn(true).when(settings).ownerReady();
        var review=UUID.randomUUID();
        var groups=new HashMap<ReviewObservation.Position,ReviewObservation.Group>();
        for(int i=0;i<3;i++){
            var identity=hash(List.of(id,review,i));
            var location=new ReviewObservation.Citation(i,0,i==0?"PERFORMANCE":"RELIABILITY",
                    i==0?"api/ShareReport.java":i==1?"dev/LocalQueue.java":"dev/Preview.java",i==0?84:25);
            groups.put(new ReviewObservation.Position(i,0,false),new ReviewObservation.Group(identity,Set.of(identity),
                    List.of(location),"example/review","6c2adca"+"b".repeat(33)));
        }
        when(observations.groups(any(),eq(id),eq(review))).thenReturn(groups);
        when(runtime.ready()).thenReturn(true);
        when(runtime.execute(eq("journey-next"),any(),any())).thenAnswer(a->{
            var facts=a.<com.fasterxml.jackson.databind.node.ObjectNode>getArgument(1).path("facts");
            assertThat(facts).hasSize(1);
            assertThat(facts.at("/0/kind").asText()).isEqualTo("accepted-finding");
            assertThat(facts.at("/0/text").asText()).contains("shared report");
            Thread.sleep(900);
            return obj("status","draft","output",obj("nextAction","verify","evidenceRefs",List.of("e2"),
                    "why","The page reads older reports that it never displays.","unknowns",List.of("Peak traffic"),
                    "suggestedOutcome","Measure the same shared link before and after the change. Confirm it reads only the latest report."));
        });
        var builder=new ProcessBuilder("node","scripts/persistent-journey.cjs",String.valueOf(port))
                .directory(new File("../frontend")).inheritIO();
        builder.environment().put("PRODUCT_OWNER",obj("token",token,"id",user.getId(),"user",obj(
                "role","PRODUCT_OWNER","firstName","Maya","lastName","Khalil","email",user.getEmail())).toString());
        builder.environment().put("GROUP14",obj("product",id,"workspace",pilot.id(),"service",service.getId(),"review",review).toString());
        var process=builder.start();
        try {
            assertThat(process.waitFor(220,TimeUnit.SECONDS)).isTrue();
            assertThat(process.exitValue()).isZero();
        } finally { if(process.isAlive()) process.destroyForcibly(); }
        verify(runtime,times(1)).execute(any(),any(),any());
    }
}
