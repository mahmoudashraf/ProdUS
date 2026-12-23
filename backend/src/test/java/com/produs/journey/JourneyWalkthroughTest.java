package com.produs.journey;

import com.fasterxml.jackson.databind.node.ObjectNode;
import com.produs.entity.User;
import com.produs.review.ReviewObservation;
import com.produs.service.MockUserService;
import com.produs.service.S3Service;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfSystemProperty;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.boot.test.mock.mockito.SpyBean;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.jdbc.Sql;

import java.net.URI;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.LocalDate;
import java.util.*;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;

import static com.produs.journey.JourneyData.*;
import static com.produs.journey.JourneyStore.Command;
import static java.nio.charset.StandardCharsets.UTF_8;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

/** Run explicitly in a fresh fork. The default test suite never opens a tunnel. */
@EnabledIfSystemProperty(named="journey.walkthrough",matches="offline|tunnel")
@SpringBootTest(webEnvironment=SpringBootTest.WebEnvironment.RANDOM_PORT, properties={
        "server.address=127.0.0.1","app.mock-auth.allowed-profiles=test","app.scanner.worker-enabled=false",
        "spring.datasource.url=jdbc:h2:mem:privateWalkthrough;DB_CLOSE_DELAY=-1;DB_CLOSE_ON_EXIT=FALSE",
        "produs.journey.enabled=true","produs.journey.drafts=true","produs.journey.execution=false",
        "produs.journey.help=false","produs.journey.max-daily-starts=4","produs.journey.timeout-seconds=120",
        "produs.journey.recommendations=false","produs.journey.reassessment=true",
        "logging.level.root=ERROR","logging.level.com.produs=ERROR"})
@ActiveProfiles("test")
@Sql("/db/changelog/V048__owner_journey.sql")
class JourneyWalkthroughTest {
    // Fixture creation here is offline; the binding itself is exercised by ProductRepositorySetupTest.
    @MockBean com.produs.review.ProductRepositorySetup repositorySetup;
    private static final List<String> TASKS=List.of("journey-next","journey-experiment","journey-interpret","journey-plan");
    private static final List<String> REFS=List.of("e3","e3","e6","e7");
    @LocalServerPort int port;
    @Autowired MockUserService login;
    @Autowired JourneySettings settings;
    @Autowired JourneyController api;
    @Autowired JourneyTasks tasks;
    @Autowired JourneyStore store;
    @Autowired JdbcTemplate db;
    @SpyBean JourneyRuntime runtime;
    @MockBean S3Service storage;
    @MockBean ReviewObservation observations;

    private static Command command(int revision,String kind,ObjectNode data){
        return new Command(UUID.randomUUID(),revision,kind,data);
    }

    private UUID seed(User owner){
        String date=LocalDate.now().toString();
        var goal=obj("goal","Will studios pay for a file collection checklist?","audience","Independent design studios",
                "milestone","First paid pilot","constraints","Two hours a week","geography","UK","revision","Trial 1");
        UUID journal=id(api.open(owner,null,command(0,"goal",goal)),"id");
        var product=id(api.save(owner,journal,command(1,"product",obj("name","Synthetic Studio Pilot"))).data(),"product");
        api.save(owner,journal,command(2,"fact",obj("topic","alternative","text","Three studios collect files by email.",
                "source","Synthetic interviews","kind","observed","direction","unknown","limits","No payment evidence","date",date)));
        api.save(owner,journal,command(3,"experiment",obj("buyer","Studio owner","offer","File checklist for 40 GBP",
                "channel","Direct","metric","Distinct paying studios","denominator",8,"threshold",2,"days",14,
                "effort","Two hours","fallback","Revise offer","guide",List.of("Who approved payment?"))));
        api.save(owner,journal,command(4,"start",obj("version",4)));
        api.save(owner,journal,command(5,"result",obj("baseline",5,"reached",8,"converted",2,"assisted",2,"date",date,
                "notes","Two distinct studios paid for the same offer. Both needed manual setup.")));
        UUID review=UUID.randomUUID();
        when(observations.groups(argThat(u->u!=null&&owner.getId().equals(u.getId())),eq(product),eq(review)))
                .thenReturn(Map.of(new ReviewObservation.Position(0,0,false),
                        new ReviewObservation.Group("synthetic-export-observation")));
        api.save(owner,journal,command(6,"finding",obj("review",review,"step",0,"index",0,
                "text","Retrying one export creates a second file. Keep exactly one file per operation and verify by repeating the same export.")));
        return product;
    }

    private void configureOffline(){
        settings.setOrigin(URI.create("https://offline.invalid"));
        settings.setApiKey("a".repeat(40));settings.setSigningKey("b".repeat(40));
        settings.setSubject("walkthrough");settings.setRelease("local");settings.setTaskHash("fixture");
        settings.setIssuer("fixture");settings.setAudience("fixture");settings.setTenantId("local");
        settings.setCustomerId("local");settings.setDeploymentId("local");settings.setRecommendations(true);
    }

    private ObjectNode offline(String code,UUID trigger,ObjectNode input,String ref) throws Exception {
        assertEquals("offline.invalid",runtime.request(code,input,trigger).uri().getHost());
        var fixture=read(Files.readString(Path.of("../docs/planning/journey-v1.json")));
        var output=(ObjectNode)fixture.path("outputs").required(code);
        output.putArray("evidenceRefs").add(ref);
        for(var step:output.path("steps"))((ObjectNode)step).putArray("evidenceRefs").add(ref);
        return runtime.parse(code,obj("taskCode",code,"status","SUCCEEDED","runId",trigger.toString(),
                "configurationVersion","local","taskConfigurationHash","fixture","outputSchemaVersion","1",
                "sideEffectsExecuted",false,"sideEffectsStatus","NONE","output",output));
    }

    @Test void fourExplicitRequests() throws Exception {
        boolean tunnel="tunnel".equals(System.getProperty("journey.walkthrough"));
        Path marker=tunnel?WalkthroughTunnel.configure(settings):null;
        if(!tunnel)configureOffline();
        assertTrue(runtime.ready());
        assertEquals(4,settings.getMaxDailyStarts());
        assertEquals(120,settings.getTimeoutSeconds());
        assertFalse(settings.isExecution());
        var token=(String)login.quickLogin(User.UserRole.PRODUCT_OWNER).get("token");
        var owner=login.getAuthenticatedUser(token);
        var product=seed(owner);
        var journal=store.lock(owner,store.lookup(owner,product,false));
        var expected=new ArrayList<ObjectNode>();
        for(int i=0;i<TASKS.size();i++){
            var snapshot=tasks.input(owner,journal,TASKS.get(i),List.of(REFS.get(i)));
            expected.add(snapshot.put("decisionRef","decision-"+(7+2*i)));
        }
        var calls=new AtomicInteger();
        var triggers=new HashSet<UUID>();
        doAnswer(call->{
            int i=calls.getAndIncrement();
            String code=call.getArgument(0);
            ObjectNode input=call.getArgument(1);
            UUID trigger=call.getArgument(2);
            check(i<TASKS.size() && TASKS.get(i).equals(code) && expected.get(i).equals(input) && triggers.add(trigger));
            WalkthroughTunnel.receipt(marker,code,trigger,false);
            System.out.println("Walkthrough: starting "+code);
            return tunnel?call.callRealMethod():offline(code,trigger,input,REFS.get(i));
        }).when(runtime).execute(any(),any(),any());
        try {
            browser(product,token,marker);
            assertEquals(4,calls.get());
            assertEquals(4,db.queryForObject("select count(*) from journey_attempts where status='draft'",Integer.class));
            var updated=store.lock(owner,journal.id());
            var runs=new HashSet<String>();
            for(int i=0;i<4;i++){
                var data=updated.at(8+2*i,"assistance").data();
                check(TASKS.get(i).equals(data.path("task").asText())&&runs.add(text(data,"run",160)));
                updated.at(9+2*i,"dismiss");
                WalkthroughTunnel.receipt(marker,TASKS.get(i),updated.at(8+2*i,"assistance").command(),true);
            }
            assertTrue(JourneyTasks.optedOut(updated));
            assertNull(updated.last("apply"));
            System.out.println("Walkthrough: PASS four saved drafts, editable fields and manual fallback");
        } finally {
            settings.setRecommendations(false);
            login.mockLogout();
            System.out.println("Walkthrough: attempts="+db.queryForObject("select count(*) from journey_attempts",Integer.class)
                    +" drafts="+db.queryForObject("select count(*) from journey_attempts where status='draft'",Integer.class));
        }
    }

    private void browser(UUID product,String token,Path marker)throws Exception{
        var builder=new ProcessBuilder("node","scripts/journey-browser.cjs",String.valueOf(port),"walkthrough",product.toString())
                .directory(Path.of("../frontend").toFile()).redirectErrorStream(true).redirectOutput(ProcessBuilder.Redirect.INHERIT);
        builder.environment().keySet().retainAll(Set.of("HOME","PATH","TMPDIR","LANG","NODE_PATH","JOURNEY_CHROMIUM","PLAYWRIGHT_BROWSERS_PATH"));
        if(marker!=null)WalkthroughTunnel.reserve(marker);
        var process=builder.start();
        try{
            try(var pipe=process.getOutputStream()){pipe.write(token.getBytes(UTF_8));}
            assertTrue(process.waitFor(600,TimeUnit.SECONDS));
            assertEquals(0,process.exitValue());
        } finally {if(process.isAlive())process.destroyForcibly();}
    }
}
