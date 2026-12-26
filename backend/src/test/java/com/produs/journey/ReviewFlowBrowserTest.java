package com.produs.journey;

import com.produs.catalog.*;
import com.produs.entity.User;
import com.produs.product.*;
import com.produs.review.ReviewObservation;
import com.produs.review.ReviewProperties;
import com.produs.scanner.*;
import com.produs.service.*;
import com.produs.workspace.WorkspaceController;
import com.produs.talent.TalentApplications;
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
    @Autowired org.springframework.jdbc.core.JdbcTemplate db;
    @Autowired TalentApplications talent;
    @Autowired MockUserService login;
    @Autowired ProductProfileRepository products;
    @Autowired WorkspaceController workspace;
    @Autowired ScannerRiskThreadRepository risks;
    @Autowired ServiceModuleRepository services;
    @Autowired CatalogCoreSeedService catalog;
    @MockBean S3Service storage;
    @SpyBean ReviewProperties settings;
    @MockBean ReviewObservation observations;
    @MockBean com.produs.review.ConnectedRepositories repositories;
    @MockBean JourneyRuntime runtime;

    @org.springframework.security.test.context.support.WithMockUser(roles="ADMIN")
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
        var inbox = new ProductProfile();
        inbox.setOwner(user);
        inbox.setName("Relay Reports");
        inbox.setRepositoryUrl("https://github.com/example/relay");
        inbox.setSummary("Improve team report loading times.");
        inbox.setTechStack("PostgreSQL, Spring");
        inbox.setBusinessStage(ProductProfile.BusinessStage.PROTOTYPE);
        products.saveAndFlush(inbox);
        var saved = UUID.randomUUID();
        var baseline = "7795546"+"a".repeat(33);
        when(repositories.releaseRevisions(user.getId(),inbox.getId()))
                .thenReturn(List.of("relay:"+"f34ca89"+"b".repeat(33)));
        String area="SK_TEAM_QUERY_LOAD";
        var citation=new ReviewObservation.Citation(1,0,area,"api/TeamReports.java",84);
        when(observations.groups(any(),eq(inbox.getId()),eq(saved))).thenReturn(Map.of(
                new ReviewObservation.Position(1,0,false),new ReviewObservation.Group("team-query",Set.of("team-query"),
                        List.of(citation),"example/relay",baseline),
                new ReviewObservation.Position(2,0,false),new ReviewObservation.Group("export-load",Set.of("export-load"),
                        List.of(new ReviewObservation.Citation(2,0,"SQL_QUERIES","api/Export.java",52)),"example/relay",baseline)));
        Map<String,Object> report = new HashMap<>();
        report.put("ref",saved);
        report.put("productId",inbox.getId());
        report.put("origin","chat");
        report.put("result","complete");
        report.put("startedAt",System.currentTimeMillis());
        report.put("source",obj("repository","example/relay","revision",baseline,"provider","GITHUB","files",List.of()));
        report.put("skills",List.of(obj("area",area,"name","Team query load","service","Query optimization"),
                obj("area","SQL_QUERIES","name","SQL queries","service","Query optimization"),
                obj("area","RELIABILITY","name","Reliability","service","Backend optimization")));
        var finding=obj("file",1,"path",citation.path(),"line",citation.line(),"priority","high","confidence","high",
                "service","Query optimization","title","Team reports load every previous version",
                "reason","The query fetches the full history before the list takes the first 20 records.",
                "impact","Large teams wait longer for the first page as their report history grows.",
                "recommendation","Limit the team query to the 20 newest reports.",
                "verify","Check that the first page reads only 20 rows and shows the newest report first.");
        var export=finding.deepCopy().put("path","api/Export.java").put("line",52).put("priority","medium")
                .put("title","Export loads each report separately").put("impact","A large export can keep the queue busy for several minutes.")
                .put("reason","Each report triggers another database query.")
                .put("recommendation","Fetch reports in batches during export.").put("verify","Compare query counts for a 100-report export.");
        var retry=finding.deepCopy().put("path","api/Delivery.java").put("line",63).put("priority","low")
                .put("title","Failed deliveries stay in the retry queue").put("service","Backend optimization")
                .put("reason","The final attempt never marks the item as failed.").put("impact","The queue can grow indefinitely.")
                .put("recommendation","Retire messages after the last delivery attempt.").put("verify","Check queue depth after the last attempt.");
        report.put("sourceUpdates",JSON.convertValue(List.of(obj("topic","OVERVIEW","findings",List.of()),
                obj("topic",area,"findings",List.of(finding),"identities",List.of("team-query")),
                obj("topic","SQL_QUERIES","findings",List.of(export),"identities",List.of("export-load")),
                obj("topic","RELIABILITY","findings",List.of(retry),"identities",List.of("retry-load"))),List.class));
        when(observations.saved(any(),eq(inbox.getId()))).thenReturn(List.of(report));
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
            if(facts.size()==3){
                assertThat(facts.at("/0/kind").asText()).isEqualTo("ai-inferred");
                assertThat(facts.toString()).doesNotContain("api/","example/relay","team-query");
                Thread.sleep(650);
                return obj("status","draft","output",obj("nextAction","request-evidence","evidenceRefs",List.of("e1"),
                        "why","The first page shows only 20 reports, but the database reads every previous version. The wait grows with the team’s history.",
                        "unknowns",List.of("The delay for a team with a large report history has not been measured."),
                        "suggestedOutcome","Compare rows read and response time before and after limiting the query."));
            }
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
        builder.environment().put("INBOX_PRODUCT",inbox.getId().toString());
        String providerToken=(String)login.quickLogin(User.UserRole.SPECIALIST).get("token");
        var specialist=login.getAuthenticatedUser(providerToken);
        var admin=login.getAuthenticatedUser((String)login.quickLogin(User.UserRole.ADMIN).get("token"));
        db.update("insert into talent_enrollment values(?,?,current_timestamp)",specialist.getId(),"local-only");
        var today=java.time.LocalDate.now();
        var profile=talent.save(specialist,new TalentApplications.Application(null,false,"Maya Lawson","Database engineer",
                "PostgreSQL, Spring, query planning","https://example.org/portfolio","Optimized report queries",
                2,today,today.plusDays(45),"USD",35000,List.of(services.findBySlug("query-optimization").orElseThrow().getId()),true,0,true));
        talent.decide(admin,profile.id(),new TalentApplications.Decision(1,"VERIFY","Local reference"));
        talent.decide(admin,profile.id(),new TalentApplications.Decision(2,"ADD","Test roster"));
        builder.environment().put("SPECIALIST",obj("token",providerToken,"id",specialist.getId(),"user",obj(
                "role","SPECIALIST","firstName","Maya","lastName","Lawson","email",specialist.getEmail())).toString());
        var process=builder.start();
        try {
            assertThat(process.waitFor(360,TimeUnit.SECONDS)).isTrue();
            assertThat(process.exitValue()).isZero();
        } finally { if(process.isAlive()) process.destroyForcibly(); }
        verify(runtime,times(2)).execute(any(),any(),any());
    }
}
