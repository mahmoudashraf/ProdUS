package com.produs.journey;

import com.fasterxml.jackson.databind.node.ObjectNode;
import com.produs.entity.User;
import com.produs.repository.UserRepository;
import com.produs.review.ReviewObservation;
import com.produs.review.ReviewObservation.Group;
import com.produs.review.ReviewObservation.Position;
import com.produs.service.S3Service;
import com.produs.catalog.*;
import com.produs.experts.*;
import com.produs.packages.*;
import com.produs.product.*;
import com.produs.scanner.*;
import com.produs.workspace.*;
import jakarta.persistence.EntityManager;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.boot.test.mock.mockito.SpyBean;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.jdbc.Sql;
import org.springframework.web.server.ResponseStatusException;
import java.util.*;
import java.time.LocalDate;
import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.*;
import static com.produs.journey.JourneyData.*;
import static com.produs.journey.JourneyStore.*;

@SpringBootTest(properties={"spring.datasource.url=jdbc:h2:mem:journey;DB_CLOSE_DELAY=-1;DB_CLOSE_ON_EXIT=FALSE",
        "produs.journey.enabled=true","produs.journey.drafts=true","produs.journey.execution=true",
        "produs.journey.assessment=true","produs.journey.help=true","produs.journey.max-daily-starts=3","produs.journey.release=local",
        "produs.journey.task-hash=local-hash","produs.journey.reassessment=true"})
@ActiveProfiles("test")
@Sql(scripts={"/db/changelog/V048__owner_journey.sql","/db/changelog/V061__expert_network.sql",
        "/db/changelog/V066__milestone_contributions.sql","/db/changelog/V071__team_coverage.sql"},
        executionPhase=Sql.ExecutionPhase.BEFORE_TEST_CLASS)
class JourneyTest {
    // Fixture creation here is offline; the binding itself is exercised by ProductRepositorySetupTest.
    @MockBean com.produs.review.ProductRepositorySetup repositorySetup;
    @Autowired JourneyController api;
    @Autowired UserRepository users;
    @Autowired ProjectWorkspaceRepository workspaces;
    @Autowired WorkspaceServiceFindingRepository scopes;
    @Autowired MilestoneRepository milestones;
    @Autowired EntityManager em;
    @SpyBean WorkspaceController workspaceApi;
    @Autowired ProductProfileRepository products;
    @Autowired PackageInstanceRepository packages;
    @Autowired CatalogCoreSeedService seed;
    @Autowired ServiceModuleRepository modules;
    @Autowired ScannerRiskThreadRepository risks;
    @Autowired ExpertProfileRepository experts;
    @Autowired JdbcTemplate db;
    @MockBean S3Service s3;
    @MockBean ReviewObservation observations;
    @MockBean JourneyRuntime runtime;

    User owner,peer;
    int v;
    UUID j;
    private User user(){
        var user=User.builder().email(UUID.randomUUID()+"@example.invalid").role(User.UserRole.PRODUCT_OWNER)
                .firstName("Test").lastName("Owner").supabaseId(UUID.randomUUID().toString()).build();
        return users.save(user);
    }
    private Command cmd(String kind,ObjectNode d){return new Command(UUID.randomUUID(),v,kind,d);}
    private Entry save(String kind,ObjectNode d){
        var result=api.save(owner,j,cmd(kind,d));
        assertThat(result.version()).isEqualTo(++v);
        return result;
    }
    private ObjectNode goal(){return obj("goal","Test a pilot","constraints","Weekends","revision","one",
            "audience","Studios","milestone","First pilot","geography","UK");}
    @BeforeEach void open(){
        owner=user();peer=user();
        j=id(api.open(owner,null,cmd("goal",goal())),"id");v=1;
    }
    private ObjectNode fact(){return obj("source","Customer interview","kind","observed","direction","supports","text","Uses email",
            "topic","alternative","limits","One buyer","date",LocalDate.now().toString());}
    @Test void withoutCodeOrAi(){
        assertThatThrownBy(()->api.save(peer,j,cmd("fact",fact()))).isInstanceOf(ResponseStatusException.class);
        save("fact",fact());
        assertThat(api.home(owner,null).path("next").asText()).contains("customers");
        var c=cmd("product",obj("name","Relaybox"));
        var product=id(api.save(owner,j,c).data(),"product");
        assertThat(api.save(owner,j,c).data().path("product").asText()).isEqualTo(product.toString());
        assertThat(api.home(owner,product).path("entries")).hasSize(v+1);
        assertThat(api.home(owner,null).path("id").isNull()).isTrue();
        assertThatThrownBy(()->api.home(peer,product)).isInstanceOf(ResponseStatusException.class);
        verify(runtime,never()).execute(any(),any(),any());
        assertThat(db.queryForObject("select count(*) from journey_attempts where journey_id=?",Integer.class,j)).isZero();
    }
    @Test void analystOnlySeesApprovedFields(){
        save("guide",obj("guide",List.of("Old","Keep")));
        var p=new ExpertProfile();p.setUser(peer);p.setDisplayName("Analyst");experts.save(p);
        com.produs.talent.TalentFixture.vetted(db,peer.getId(),p.getId(),false,UUID.randomUUID());
        String due=LocalDate.now().plusDays(5).toString();
        var offer=api.publish(peer,obj("role","Business analyst","mode","review","terms","Tax unknown","deliverable","Brief",
                "window","2 days","basis","hourly","fees",0,"language","English","rate",9000,"currency","USD","minMinutes",40,"maxMinutes",60,"valid",due));
        assertThat(offer.path("min").asLong()).isEqualTo(6000);
        var brief=obj("mode","review","recipient",peer.getId(),"offer",1,"ceiling",9000,"question","Check these","output","Two edits","due",due);
        save("brief",brief.put("guide",2).put("step","guide"));
        assertThat(api.inbox(peer)).isEmpty();
        var sent=save("send",obj("brief",v));var id=id(sent.data(),"id");
        assertThat(api.inbox(peer).toString()).doesNotContain("Weekends","Test a pilot",owner.getEmail());
        assertThat(api.inbox(peer).getFirst().at("/brief/questions")).hasSize(2);
        var quote=obj("version",1,"action","quote","total",9100,"scope","Two edits","valid",due,"due",due);
        assertThatThrownBy(()->api.reply(user(),id,quote)).isInstanceOf(ResponseStatusException.class);
        api.reply(peer,id,quote);
        var accept=obj("id",id,"version",2,"action","accept-quote");
        assertThatThrownBy(()->save("response",accept)).isInstanceOf(ResponseStatusException.class);
        api.reply(peer,id,quote.put("version",2).put("total",8000));
        assertThatThrownBy(()->save("response",accept)).isInstanceOf(ResponseStatusException.class);
        save("response",accept.put("version",3));
        api.reply(peer,id,obj("version",4,"action","reply","note","Ask buyer","limits","Advice only","edits",
                List.of(obj("index",0,"text","Who approved it?"),obj("index",1,"text","Who paid?"))));
        var applied=save("response",obj("id",id,"version",5,"action","apply-feedback","guide",2,"selected",List.of("0")));
        assertThat(applied.data().path("guide").toString()).isEqualTo("[\"Who approved it?\",\"Keep\"]");
        assertThat(api.inbox(peer)).isEmpty();
    }
    @Test void technicalConsultationsKeepTheSelectedRoleAndShareOnlyTheApprovedQuestion(){
        var profile=new ExpertProfile();profile.setUser(peer);profile.setDisplayName("Engineer");experts.save(profile);
        com.produs.talent.TalentFixture.vetted(db,peer.getId(),profile.getId(),false,UUID.randomUUID());
        String due=LocalDate.now().plusDays(5).toString();
        var data=obj("mode","review","terms","Estimate first","deliverable","Fix and verification plan",
                "window","2 days","basis","quote","language","English","currency","USD","valid",due);
        api.publish(peer,data.put("role","Software engineer"));
        api.publish(peer,data.put("revision",1).put("role","Performance engineer"));
        assertThat(api.home(owner,null).path("offers").toString()).contains("Performance engineer");
        save("brief",obj("mode","review","recipient",peer.getId(),"offer",2,"ceiling",9000,
                "question","How can we check booking latency?","output","Fix plan","due",due,"step","home"));
        assertThat(api.inbox(peer)).isEmpty();
        save("send",obj("brief",v));
        assertThat(api.inbox(peer).getFirst().path("brief").toString())
                .contains("Performance engineer","How can we check booking latency?")
                .doesNotContain("Weekends","Test a pilot",owner.getEmail());
    }
    @Test void offerCanBePausedAndRepublishedButNotOverwrittenByAnOldForm(){
        var profile=new ExpertProfile();profile.setUser(peer);profile.setDisplayName("Consultant");experts.save(profile);
        com.produs.talent.TalentFixture.vetted(db,peer.getId(),profile.getId(),false,UUID.randomUUID());
        var data=obj("role","Business analyst","mode","review","terms","Scope only","deliverable","Brief",
                "window","2 days","basis","quote","language","English","currency","USD","valid",LocalDate.now().plusDays(4).toString());
        assertThat(api.ownOffer(peer).path("revision").asInt()).isZero();
        api.publish(peer,data);
        assertThat(api.ownOffer(owner).has("deliverable")).isFalse();
        assertThat(api.home(owner,null).path("offers").toString()).contains("Consultant");
        var paused=api.publish(peer,obj("revision",1,"paused",true));
        assertThat(paused.path("revision").intValue()).isEqualTo(2);
        assertThat(api.home(owner,null).path("offers").toString()).doesNotContain("Consultant");
        conflict(()->api.publish(peer,data.put("revision",1)));
        assertThat(api.publish(peer,data.put("revision",2)).path("revision").intValue()).isEqualTo(3);
        assertThat(api.home(owner,null).path("offers").toString()).contains("Consultant");
    }

    @Test void assessmentRequiresSelectedEvidenceAndKeepsClarificationInItsOwnTopic(){
        when(runtime.ready()).thenReturn(true);
        save("fact",fact());save("fact",fact().put("text","Unshared interview"));
        var req=obj("task","journey-assess","topic","alternative","confirm",true,"refs",List.of());
        for(var refs:List.of(List.of(),List.of("e2","e2"),List.of("e1"))){
            req.set("refs",JSON.valueToTree(refs));
            assertThatThrownBy(()->api.assist(owner,j,cmd("assistance",req))).isInstanceOf(ResponseStatusException.class);
        }
        verify(runtime,never()).execute(any(),any(),any());
        req.set("refs",JSON.valueToTree(List.of("e2")));
        var output=obj("topic","costs","nextAction","hold","why","Evidence missing",
                "suggestedOutcome","Ask for another quote","evidenceRefs",List.of("e2"),"unknowns",List.of("Cost"));
        when(runtime.execute(any(),any(),any())).thenReturn(obj("status","draft","output",output))
            .thenReturn(obj("status","draft","output",output.deepCopy().put("topic","alternative")
                    .set("evidenceRefs",JSON.valueToTree(List.of("e3")))))
            .thenAnswer(a->{
                ObjectNode input=a.getArgument(1);
                assertThat(input.toString()).contains("alternative","Uses email").doesNotContain("Unshared interview","prepare-test");
                return obj("status","input-required","question","What do they pay?");
            });
        for(int i=0;i<2;i++){
            var response=api.assist(owner,j,cmd("assistance",req));v++;
            assertThat(response.path("status").asText()).isEqualTo("unconfirmed");
            assertThat(response.has("output")).isFalse();
        }
        var command=cmd("assistance",req);
        var answer=api.assist(owner,j,command);
        assertThat(answer.path("topic").asText()).isEqualTo("alternative");
        assertThat(answer.path("question").asText()).isEqualTo("What do they pay?");
        assertThat(api.assist(owner,j,command)).isEqualTo(answer);
        verify(runtime,times(3)).execute(any(),any(),any());
    }

    @org.junit.jupiter.params.ParameterizedTest
    @org.junit.jupiter.params.provider.ValueSource(strings={"demand","alternative"})
    void selectedEvidenceCanBeKeptOnceWithoutChangingTheOriginal(String topic) {
        when(runtime.ready()).thenReturn(true);
        var evidence = save("fact",fact().put("topic",topic));
        var original=api.home(owner,null).at("/entries/1/data");
        assertThat(original.toString()).isEqualTo(evidence.data().toString());
        when(runtime.execute(eq("journey-assess"),any(),any())).thenAnswer(a -> {
            ObjectNode input=a.getArgument(1);
            assertThat(input.path("topic").asText()).isEqualTo(topic);
            assertThat(input.at("/facts/0/kind").asText()).isEqualTo("observed");
            assertThat(input.at("/facts/0/ref").asText()).isEqualTo("e2");
            assertThat(input.path("available")).isEqualTo(JSON.valueToTree(List.of("request-evidence","hold")));
            return obj("status","draft","output",obj("topic",topic,"nextAction","hold","why","Not enough data",
                    "evidenceRefs",List.of("e2"),"unknowns",List.of("Volume"),"suggestedOutcome","Compare two studios"));
        });
        var request=cmd("assistance",obj("task","journey-assess","topic",topic,"confirm",true,"refs",List.of("e2")));
        assertThat(api.assist(owner,j,request).path("status").asText()).isEqualTo("draft");
        v++;
        var edited=cmd("keep",obj("version",v,"nextStep","Estimate the busy week first"));
        var saved=api.save(owner,j,edited);
        assertThat(saved.data().path("topic").asText()).isEqualTo(topic);
        assertThat(api.save(owner,j,edited)).isEqualTo(saved);
        var after=api.home(owner,null);
        assertThat(after.at("/entries/1/data")).isEqualTo(original);
        assertThat(after.at("/entries/2/data/output/suggestedOutcome").asText()).isEqualTo("Compare two studios");
        assertThat(after.at("/entries/3/data/nextStep").asText()).isEqualTo("Estimate the busy week first");
        verify(runtime,times(1)).execute(any(),any(),any());
    }

    @Test void taskTimeoutStaleAndExplicitRecovery(){
        var request=obj("task","journey-next","refs",List.of(),"confirm",true);
        assertThatThrownBy(()->api.assist(owner,j,cmd("assistance",request))).isInstanceOf(ResponseStatusException.class);
        when(runtime.ready()).thenReturn(true);
        var first=cmd("assistance",request);
        when(runtime.execute(any(),any(),any())).thenThrow(new RuntimeException("lost"))
            .thenAnswer(a->{save("fact",fact());return obj("status","draft","output",obj());})
            .thenReturn(obj("status","draft","output",obj("nextAction","hold","why","Example","evidenceRefs",List.of("e3"),
                    "unknowns",List.of(),"suggestedOutcome","Test")));
        assertThat(api.assist(owner,j,first).path("status").asText()).isEqualTo("unconfirmed");
        api.assist(owner,j,first);v++;
        assertThat(api.assist(owner,j,cmd("assistance",request)).path("status").asText()).isEqualTo("stale");
        request.set("refs",JSON.valueToTree(List.of("e3")));
        assertThat(api.assist(owner,j,cmd("assistance",request)).path("status").asText()).isEqualTo("draft");v++;
        save("dismiss",obj("version",v));
        var old=save("guide",obj("guide",List.of("Who pays?")));
        save("guide",obj("guide",List.of("Who buys?")));
        save("restore",obj("version",old.version(),"kind","guide"));
        verify(runtime,times(3)).execute(any(),any(),any());
    }
    @Test void nextStepOnlyUsesSelectedNotesAndHonoursOptOut(){
        when(runtime.ready()).thenReturn(true);
        save("fact",fact().put("topic","operations").put("text","Private time log"));
        save("fact",fact());
        var c=cmd("assistance",obj("task","journey-next","refs",List.of("e3"),"confirm",true));
        when(runtime.execute(any(),any(),any())).thenAnswer(a->{
            ObjectNode input=a.getArgument(1);
            assertThat(input.toString()).contains("Uses email").doesNotContain("Private time log","prepare-test","review-results");
            return obj("status","draft","output",obj("nextAction","request-evidence","why","One source",
                    "unknowns",List.of("Other buyers"),"suggestedOutcome","Confirm demand","evidenceRefs",List.of("e3")));
        });
        var response=api.assist(owner,j,c);v++;
        assertThat(api.home(owner,null).at("/entries/3/data/output/why").asText()).isEqualTo("One source");
        assertThat(api.assist(owner,j,c)).isEqualTo(response);
        assertThatThrownBy(()->api.assist(peer,j,c)).isInstanceOf(ResponseStatusException.class);
        save("preference",obj("optedOut",true));
        assertThat(api.home(owner,null).at("/entries/3/data").has("output")).isFalse();
        assertThatThrownBy(()->api.save(owner,j,c)).isInstanceOf(ResponseStatusException.class);
        assertThatThrownBy(()->api.assist(owner,j,c)).isInstanceOf(ResponseStatusException.class);
        save("preference",obj("optedOut",false));
        assertThatThrownBy(()->api.assist(owner,j,c)).isInstanceOf(ResponseStatusException.class);
        verify(runtime,times(1)).execute(any(),any(),any());
    }
    @Test void technicalChecksRequireEngineeringEvidenceNotCustomerInterest(){
        var product=id(save("product",obj("name","Review")).data(),"product");
        var review=UUID.randomUUID();
        observation(product,review,"lookup");
        save("finding",obj("review",review,"step",1,"index",0,"text","Check the query"));
        save("preview",obj("steps",List.of(diy("query","e3"))));
        save("approve",obj("preview",v,"selected",List.of("query")));
        var work=save("apply",obj("approval",v));
        save("fact",fact().put("topic","demand"));
        var proof=obj("work",work.version(),"step","query","fact",v,"target","one","accept",true,
                "status","fixed","coverage","Query returned one row");
        assertThatThrownBy(()->save("proof",proof)).isInstanceOf(ResponseStatusException.class);
        save("fact",fact().put("topic","delivery"));
        assertThat(save("proof",proof.put("fact",v)).data().path("comparable").asBoolean()).isTrue();
    }
    private void observation(UUID product, UUID review, String identity) {
        when(observations.groups(owner,product,review)).thenReturn(Map.of(new Position(1,0,false),new Group(identity)));
    }
    @Test void planOnlyUsesAcceptedFindingsAndRechecksBeforeExecution(){
        var product=id(save("product",obj("name","Existing product")).data(),"product");
        when(runtime.ready()).thenReturn(true);
        UUID review=UUID.randomUUID();
        observation(product,review,"pinned");
        save("fact",fact());
        var request=obj("task","journey-plan","refs",List.of("e3"),"confirm",true);
        assertThatThrownBy(()->api.assist(owner,j,cmd("assistance",request))).isInstanceOf(ResponseStatusException.class);
        save("finding",obj("review",review,"step",1,"index",0,"text","Check interrupted deletion"));
        request.set("refs",JSON.valueToTree(List.of("e4")));
        var step=obj("ref","one","kind","fix","title","Test interruption","proof","Rehearsal","dependsOn",List.of(),"evidenceRefs",List.of("e4"));
        when(runtime.execute(any(),any(),any())).thenAnswer(a->{
            ObjectNode input=a.getArgument(1);
            assertThat(input.toString()).contains("accepted-finding","Check interrupted deletion")
                    .doesNotContain(review.toString(),"pinned","Uses email","prepare-test");
            return obj("status","draft","output",obj("nextAction","prepare-plan","why","Verify first","unknowns",List.of(),
                    "suggestedOutcome","Confirm recovery","steps",List.of(step),"evidenceRefs",List.of("e4")));
        });
        var result=api.assist(owner,j,cmd("assistance",request));v++;
        assertThat(result.at("/output/steps/0/title").asText()).isEqualTo("Test interruption");
        save("preview",obj("steps",List.of(step.put("route","DIY").put("assignee","Me"))));
        save("approve",obj("preview",v,"selected",List.of("one")));
        observation(product,review,"changed");
        assertThatThrownBy(()->save("apply",obj("approval",v))).isInstanceOf(ResponseStatusException.class);
        assertThat(api.home(owner,product).path("outstanding")).isEmpty();
    }
    private ObjectNode diy(String ref,String... refs){
        return obj("ref",ref,"kind","test","title","Interrupt deletion","proof","Restore the file once",
                "assignee","Me","route","DIY","dependsOn",List.of(),"evidenceRefs",List.of(refs));
    }
    private void conflict(Runnable action){
        assertThatThrownBy(action::run).isInstanceOfSatisfying(ResponseStatusException.class,
                ex->assertThat(ex.getStatusCode().value()).isEqualTo(409));
    }
    @Test void overviewKeepsCitedAdviceSeparateFromWorkAndRejectsOldOrForeignRequests(){
        var product=id(save("product",obj("name","Relay")).data(),"product");
        var ref=UUID.randomUUID();
        var detail=Map.of("title","Load reports once","path","report.java","line",12,"impact","Slow list",
                "recommendation","Use pagination","confidence","high","priority","high","verify","Measure times");
        var report=Map.<String,Object>of("productId",product,"ref",ref,"result","complete","sourceUpdates",
                List.of(Map.of("topic","PERFORMANCE","findings",List.of(detail),"identities",List.of("one"))));
        when(observations.saved(owner,product)).thenReturn(List.of(report,report));
        when(runtime.ready()).thenReturn(true);
        var view=api.home(owner,product).path("improvement");
        assertThat(view.path("candidates")).hasSize(1);
        var request=new ImprovementOverview.Request(UUID.randomUUID(),view.path("snapshot").asText(),true);
        assertThatThrownBy(()->api.prioritize(peer,product,request)).isInstanceOf(ResponseStatusException.class);
        assertThatThrownBy(()->api.prioritize(owner,product,new ImprovementOverview.Request(UUID.randomUUID(),
                request.snapshot(),false))).isInstanceOf(ResponseStatusException.class);
        verify(runtime,never()).execute(any(),any(),any());
        var result=obj("nextAction","request-evidence","why","Long wait","suggestedOutcome","Measure the list",
                "unknowns",List.of("Peak traffic"),"evidenceRefs",List.of("e1"));
        when(runtime.execute(eq("journey-next"),any(),any())).thenReturn(obj("status","draft","output",result));
        var draft=api.prioritize(owner,product,request);
        assertThat(draft.path("finding").asText()).isEqualTo("one");
        assertThat(api.prioritize(owner,product,request)).isEqualTo(draft);
        assertThat(api.prioritize(owner,product,new ImprovementOverview.Request(UUID.randomUUID(),
                request.snapshot(),true))).isEqualTo(draft);
        assertThat(api.home(owner,product).path("version").asInt()).isEqualTo(v);
        assertThat(api.home(owner,product).at("/improvement/advice")).isEqualTo(draft);
        save("preference",obj("optedOut",true));
        assertThat(api.home(owner,product).at("/improvement/advice").isMissingNode()).isTrue();
        conflict(()->api.prioritize(owner,product,request));
        verify(runtime,times(1)).execute(any(),any(),any());
    }

    @Test void adviceRequiresOneOfferedCitationAndNoPrematurePlanning(){
        var view=new ImprovementOverview.Snapshot(List.of("one","two"),"pin",obj(
                "available",List.of("request-evidence","hold","prepare-plan"),"facts",
                List.of(obj("ref","e1","kind","ai-inferred"),obj("ref","e2","kind","accepted-finding"))));
        for(var refs:List.of(List.of(),List.of("e1"),List.of("e3"),List.of("e1","e2"))){
            var answer=obj("status","draft","output",obj("nextAction","prepare-plan","why","A",
                    "suggestedOutcome","B","unknowns",List.of(),"evidenceRefs",refs));
            assertThatThrownBy(()->ImprovementOverview.validate(view,answer)).isInstanceOf(ResponseStatusException.class);
        }
    }
    private Group repeated(UUID product,UUID review){
        var group=new Group("first",Set.of("first","second"),List.of(
                new ReviewObservation.Citation(1,0,"RELIABILITY","src/orders.ts",12),
                new ReviewObservation.Citation(3,1,"DEVOPS","src/orders.ts",12)));
        when(observations.groups(owner,product,review)).thenReturn(Map.of(
                new Position(1,0,false),group,new Position(3,1,false),group));
        return group;
    }
    @Test void mixedReportRejectsInventoryAndPlansExactMatchesOnlyOnce(){
        var product=id(save("product",obj("name","Pilot")).data(),"product");
        var review=UUID.randomUUID();
        var group=repeated(product,review);
        var inventory=obj("review",review,"step",2,"index",0,"text","Policy");
        assertThatThrownBy(()->save("finding",inventory)).isInstanceOf(ResponseStatusException.class);
        var manual=diy("manual");
        manual.set("observation",inventory);
        assertThatThrownBy(()->save("preview",obj("steps",List.of(manual)))).isInstanceOf(ResponseStatusException.class);

        var first=obj("review",review,"step",1,"index",0,"text","Check ordering");
        var second=obj("review",review,"step",3,"index",1,"text","Check ordering",
                "identity","client-value","citations",List.of("client-value"));
        var finding=save("finding",second);
        assertThat(finding.data().path("identity").asText()).isEqualTo("first");
        assertThat(finding.data().path("step").asInt()).isEqualTo(3);
        assertThat(finding.data().path("index").asInt()).isEqualTo(1);
        assertThat(finding.data().get("citations")).isEqualTo(JSON.valueToTree(group.citations()));
        assertThatThrownBy(()->save("finding",first)).isInstanceOf(ResponseStatusException.class);
        assertThat(api.home(owner,product).at("/entries/2/data/planningEligible").asBoolean()).isTrue();
        var accepted=diy("verify","e"+finding.version());
        manual.set("observation",first);
        assertThatThrownBy(()->save("preview",obj("steps",List.of(accepted,manual))))
                .isInstanceOf(ResponseStatusException.class);
        save("preview",obj("steps",List.of(accepted)));
        save("approve",obj("preview",v,"selected",List.of("verify")));
        save("apply",obj("approval",v));
        for(var link:List.of(first,second)){
            manual.set("observation",link);
            conflict(()->save("preview",obj("steps",List.of(manual))));
        }
        assertThat(api.home(owner,product).at("/entries/2/data/planningEligible").asBoolean(true)).isFalse();
        verify(runtime,never()).execute(any(),any(),any());
    }
    @Test void receiptFromBeforeGroupingBlocksBothOriginalIndices(){
        var product=id(save("product",obj("name","Pilot")).data(),"product");
        var review=UUID.randomUUID();
        var second=obj("review",review,"step",3,"index",1);
        when(observations.groups(owner,product,review)).thenReturn(Map.of(new Position(3,1,false),new Group("second")));
        var manual=diy("manual");
        manual.set("observation",second);
        save("preview",obj("steps",List.of(manual)));
        save("approve",obj("preview",v,"selected",List.of("manual")));
        save("apply",obj("approval",v));
        repeated(product,review);
        for(var link:List.of(obj("review",review,"step",1,"index",0),second)){
            manual.set("observation",link);
            conflict(()->save("preview",obj("steps",List.of(manual))));
        }
    }
    @Test void oldInventoryNotesStayReadableButCannotSupplyPlansOrApprovals(){
        var product=id(save("product",obj("name","Pilot")).data(),"product");
        var review=UUID.randomUUID();
        observation(product,review,"old-inventory");
        var note=save("finding",obj("review",review,"step",1,"index",0,"text","Existing policy"));
        var ref="e"+note.version();
        var draft=obj("steps",List.of(diy("verify",ref)));
        save("preview",draft);
        when(observations.groups(owner,product,review)).thenReturn(Map.of());
        var data=api.home(owner,product).at("/entries/2/data");
        assertThat(data.path("text").asText()).isEqualTo("Existing policy");
        assertThat(data.path("planningEligible").asBoolean(true)).isFalse();
        conflict(()->save("approve",obj("preview",v,"selected",List.of("verify"))));
        conflict(()->save("preview",draft));
        when(runtime.ready()).thenReturn(true);
        var request=obj("task","journey-plan","refs",List.of(ref),"confirm",true);
        conflict(()->api.assist(owner,j,cmd("assistance",request)));
        verify(runtime,never()).execute(any(),any(),any());
    }
    @Test void manuallyAssignedObservationCannotBeAssignedAgainThroughAnAcceptedRef(){
        var product=id(save("product",obj("name","Pilot")).data(),"product");
        var review=UUID.randomUUID();
        observation(product,review,"deletion");
        var observation=obj("review",review,"step",1,"index",0,"identity","client-value");
        var manual=diy("verify");
        manual.set("observation",observation);
        save("preview",obj("steps",List.of(manual)));
        save("approve",obj("preview",v,"selected",List.of("verify")));
        var applied=save("apply",obj("approval",v));
        assertThat(applied.data().at("/steps/0/observation/identity").asText()).isEqualTo("deletion");
        assertThat(applied.data().at("/receipts/verify/state").asText()).isEqualTo("brief-ready");

        var finding=save("finding",observation.put("text","Deletion may be interrupted"));
        when(runtime.ready()).thenReturn(true);
        var draft=obj("task","journey-plan","refs",List.of("e"+finding.version()),"confirm",true);
        conflict(()->api.assist(owner,j,cmd("assistance",draft)));
        conflict(()->save("preview",obj("steps",List.of(diy("retry","e"+finding.version())))));
        conflict(()->save("preview",obj("steps",List.of(manual))));
        assertThat(api.home(owner,product).path("outstanding")).hasSize(1);
        verify(runtime,never()).execute(any(),any(),any());
    }
    @Test void oneApprovalCanShareAFindingButLaterManualAndReacceptedAliasesCannot(){
        var product=id(save("product",obj("name","Pilot")).data(),"product");
        var review=UUID.randomUUID();
        when(observations.groups(owner,product,review)).thenReturn(Map.of(
                new Position(1,0,false),new Group("deletion"), new Position(1,1,false),new Group("performance")));
        var observation=obj("review",review,"step",1,"index",0);
        var finding=observation.deepCopy().put("text","Check interrupted deletion");
        String ref="e"+save("finding",finding).version();
        String other="e"+save("finding",observation.deepCopy().put("index",1).put("text","Measure latency")).version();
        String shared="e"+save("fact",fact()).version();
        var fix=diy("repair",ref).put("kind","fix").put("title","Make deletion recoverable");
        fix.putArray("dependsOn").add("verify");
        var excluded=diy("performance",other,shared);
        save("preview",obj("steps",List.of(diy("verify",ref,shared),fix,excluded)));
        assertThatThrownBy(()->save("approve",obj("preview",v,"selected",List.of("repair"))))
                .isInstanceOf(ResponseStatusException.class);
        var approval=save("approve",obj("preview",v,"selected",List.of("verify","repair")));
        var applied=save("apply",obj("approval",v));
        assertThat(hash(applied.data().path("steps"))).isEqualTo(approval.data().path("digest").asText());
        assertThat(applied.data().path("receipts")).hasSize(2);
        for(var step:List.of("verify","repair"))
            assertThat(applied.data().at("/receipts/"+step+"/command").asText()).isEqualTo(approval.command()+":"+step);
        var manual=diy("manual");
        manual.set("observation",observation.put("identity","different"));
        conflict(()->save("preview",obj("steps",List.of(manual))));
        conflict(()->save("preview",obj("steps",List.of(diy("retry",ref)))));
        save("preview",obj("steps",List.of(excluded)));

        save("goal",goal().put("revision","two"));
        String alias="e"+save("finding",finding).version();
        conflict(()->save("preview",obj("steps",List.of(diy("retry",alias)))));
        verify(runtime,never()).execute(any(),any(),any());
    }
    @Test void colleagueCanBeRemovedWithoutAProductOrAnAiRequest(){
        save("brief",obj("mode","colleague","question","Who buys?","output","Feedback","email",peer.getEmail(),"due",LocalDate.now().plusDays(1).toString()));
        var sent=save("send",obj("brief",v));
        var ref=id(sent.data(),"id");
        assertThat(api.inbox(peer)).hasSize(1);
        save("response",obj("id",ref,"version",1,"action","cancel"));
        assertThat(api.inbox(peer)).isEmpty();
        assertThatThrownBy(()->api.reply(peer,ref,obj("version",2,"action","reply"))).isInstanceOf(ResponseStatusException.class);
        verify(runtime,never()).execute(any(),any(),any());
    }
    @Test void retiredExperimentsAreReadOnlyAndCannotSpendAnAiStart(){
        when(runtime.ready()).thenReturn(true);
        for(var kind:List.of("experiment","start","result","trial"))
            assertThatThrownBy(()->save(kind,obj())).isInstanceOf(ResponseStatusException.class);
        for(var task:List.of("journey-experiment","journey-interpret"))
            assertThatThrownBy(()->api.assist(owner,j,cmd("assistance",obj("task",task,"refs",List.of(),"confirm",true))))
                    .isInstanceOf(ResponseStatusException.class);
        assertThat(api.home(owner,null).at("/flags/reassessment").asBoolean()).isFalse();
        assertThat(api.home(owner,null).path("activity")).isEmpty();
        verify(runtime,never()).execute(any(),any(),any());
        save("fact",fact());
        save("preview",obj("steps",List.of(diy("check","e2"))));
        save("goal",goal().put("revision","two"));
        conflict(()->save("preview",obj("steps",List.of(diy("check","e2")))));
        conflict(()->api.assist(owner,j,cmd("assistance",obj("task","journey-next","refs",List.of("e2"),"confirm",true))));
    }
    @Test void closingAnApprovedPilotStopsRemindersAndRequestsWithoutErasingHistory(){
        save("fact",fact().put("topic","recovery"));
        save("decision",obj("outcome","limited-pilot","next",LocalDate.now().toString(),"reminder",true,
                "confirm",true,"recovery",v,"reason","Private","limits","Private","responder","Private","exceptions","None"));
        var closed=save("decision",obj("outcome","withdraw","decision",v,"reason","Private","confirm",true));
        var journal=api.home(owner,null);
        assertThat(journal.path("closed").asBoolean()).isTrue();
        assertThat(journal.has("reminder")).isFalse();
        assertThat(journal.path("safeSummary")).isEqualTo(obj("asOf",closed.time(),"outcome","withdraw","releaseVerified",false));
        conflict(()->save("reminder",obj("enabled",true)));
        conflict(()->save("followup",obj("decision",v)));
        when(runtime.ready()).thenReturn(true);
        conflict(()->api.assist(owner,j,cmd("assistance",obj("task","journey-next","refs",List.of(),"confirm",true))));
        verify(runtime,never()).execute(any(),any(),any());
        save("goal",goal().put("revision","two"));
        var again=api.home(owner,null);
        assertThat(again.path("closed").asBoolean()).isFalse();
        assertThat(again.has("recovery")).isFalse();
        assertThat(again.at("/safeSummary/outcome").asText()).isEqualTo("revisit");
        assertThat(again.path("entries")).hasSize(5);
    }
    @Test void specialistKeepsInboxButHasNoOwnerActions(){
        when(runtime.ready()).thenReturn(true);
        peer.setRole(User.UserRole.SPECIALIST);
        var flags=api.capabilities(peer);
        assertThat(flags.path("help").asBoolean()).isTrue();
        for(String key:List.of("drafts","assistance","execution","assessment")){
            assertThat(flags.path(key).asBoolean()).isFalse();
            assertThat(api.capabilities(owner).path(key).asBoolean()).isTrue();
        }
        assertThatThrownBy(()->api.home(peer,null)).isInstanceOf(ResponseStatusException.class);
        assertThat(api.inbox(peer)).isEmpty();
    }
    @Test void latestRecoveryMustSupportThisRelease(){
        var check=fact().put("topic","recovery");
        save("fact",check);
        var decision=obj("outcome","limited-pilot","recovery",v,"confirm",true,"reason","Small pilot",
                "limits","5","responder","Founder","exceptions","None","next",LocalDate.now().toString());
        save("fact",check.deepCopy().put("direction","contradicts"));
        save("fact",check.deepCopy().put("date",LocalDate.now().minusDays(2).toString()));
        var home=api.home(owner,null);
        assertThat(home.at("/recovery/version").asInt()).isEqualTo(3);
        assertThat(home.at("/recovery/confirmed").asBoolean()).isFalse();
        assertThatThrownBy(()->save("decision",decision)).isInstanceOf(ResponseStatusException.class);
        assertThatThrownBy(()->save("decision",decision.put("outcome","proceed"))).isInstanceOf(ResponseStatusException.class);
        assertThat(save("decision",decision.put("outcome","hold")).data().path("recovery").asInt()).isZero();
        save("fact",check.deepCopy().put("kind","owner-reported"));
        assertThatThrownBy(()->save("decision",decision.put("outcome","proceed").put("recovery",v)))
                .isInstanceOf(ResponseStatusException.class);
        save("fact",check);
        assertThat(api.home(owner,null).at("/recovery/confirmed").asBoolean()).isTrue();
        save("decision",decision.put("recovery",v));
        save("goal",goal().put("revision","two"));
        assertThat(api.home(owner,null).has("recovery")).isFalse();
        assertThatThrownBy(()->save("decision",decision)).isInstanceOf(ResponseStatusException.class);
    }
    @Test void retiredCostsStayInHistoryButCannotDriveSuggestionsOrWork(){
        when(runtime.ready()).thenReturn(true);
        var costs=obj("currency","GBP","basis","forecast","period","December","sources","Estimate","exclusions","Tax",
                "customers",20,"price",4900,"fixed",10000,"variable",800,"shared",240,"minutes",45,"capacity",1440,
                "hourly",3000,"stressMinutes",90,"stressVariable",1400);
        assertThatThrownBy(()->save("costs",costs)).isInstanceOf(ResponseStatusException.class);
        save("fact",fact());
        db.update("update journey_entries set kind='costs', body=? where journey_id=? and revision=2",
                JourneyCosts.costs(costs).toString(),j);
        var home=api.home(owner,null);
        assertThat(home.at("/entries/1/data/stress/over").asInt()).isEqualTo(600);
        assertThat(home.path("next").asText()).doesNotContain("busy month","cost");
        assertThatThrownBy(()->save("preview",obj("steps",List.of(diy("check","e2")))))
                .isInstanceOf(ResponseStatusException.class);
        save("fact",fact());
        for(var request:List.of(obj("task","journey-assess","topic","costs","refs",List.of("e3")),
                obj("task","journey-next","refs",List.of("e2"))))
            assertThatThrownBy(()->api.assist(owner,j,cmd("assistance",request.put("confirm",true))))
                    .isInstanceOf(ResponseStatusException.class);
        assertThat(api.home(owner,null).path("activity")).isEmpty();
        verify(runtime,never()).execute(any(),any(),any());
    }
    @Test void ownerOnlyFollowUpDoesNotCarryOverToAnotherVersion(){
        var due=LocalDate.now().toString();
        save("decision",obj("outcome","hold","reason","Privately reconsider","responder","Owner","limits","None",
                "exceptions","None","next",due,"reminder",true));
        var home=api.home(owner,null);
        assertThat(home.path("reminder").asText()).isEqualTo(due);
        assertThat(home.path("safeSummary").toString()).doesNotContain("Privately","Owner");
        save("reminder",obj("enabled",false));
        assertThat(api.home(owner,null).has("reminder")).isFalse();
        var log=obj("decision",2,"date",due,"source","Support log","notes","Test","eligible",4,"repeated",3);
        assertThat(save("followup",log).data().path("next").asText()).isEqualTo("retention");
        save("followup",log.put("capacity",600).put("minutes",1200));
        assertThat(api.home(owner,null).path("next").asText()).contains("support");
        save("followup",log.put("incidents",1));
        assertThat(api.home(owner,null).path("next").asText()).contains("impact");
        save("fact",fact().put("topic","operations"));
        assertThat(api.home(owner,null).path("next").asText()).contains("impact");
        save("goal",goal().put("revision","two"));
        assertThatThrownBy(()->save("followup",log)).isInstanceOf(ResponseStatusException.class);
    }
    private record Delivery(ProductProfile product,ProjectWorkspace workspace,ServiceModule service,UUID selected,UUID excluded){
        ObjectNode step(){
            return obj("ref","s1","kind","fix","title","Confirm recovery","proof","Rehearse interrupted deletion",
                    "route","workspace","dependsOn",List.of(),"evidenceRefs",List.of(),"assignee","Me",
                    "workspace",workspace.getId(),"service",service.getId(),"risks",List.of(selected));
        }
    }
    private Delivery delivery(){
        seed.seedCoreCatalog();
        UUID product=id(save("product",obj("name","Pilot")).data(),"product");
        var profile=products.findById(product).orElseThrow();
        var pack=new PackageInstance();pack.setProductProfile(profile);pack.setOwner(owner);pack.setName("Delivery");packages.save(pack);
        var w=new ProjectWorkspace();w.setPackageInstance(pack);w.setOwner(owner);w.setName("Pilot");workspaces.save(w);
        var service=modules.findAll().stream().filter(m->m.isActive()&&m.isVisible()).findFirst().orElseThrow();
        return new Delivery(profile,w,service,risk(profile,service),risk(profile,service));
    }
    private void assertNoAssignment(Delivery d){
        assertThat(db.queryForObject("select count(*) from package_modules where package_instance_id=?",
                Integer.class,d.workspace().getPackageInstance().getId())).isZero();
        assertThat(milestones.findByWorkspaceIdOrderByCreatedAtAsc(d.workspace().getId())).isEmpty();
        assertThat(scopes.findByWorkspaceIdAndServiceModuleIdOrderByUpdatedAtDesc(d.workspace().getId(),d.service().getId()))
                .noneMatch(scope->scope.getStatus()==WorkspaceServiceFinding.WorkspaceServiceFindingStatus.INCLUDED);
        assertThat(risks.findById(d.selected()).orElseThrow().getWorkspace()).isNull();
        assertThat(risks.findById(d.excluded()).orElseThrow().getWorkspace()).isNull();
        assertThat(db.queryForObject("select count(*) from journey_entries where journey_id=? and kind='apply'",Integer.class,j)).isZero();
    }

    @Test void assignCitedFixOnceAndKeepVerificationLinked() {
        var d=delivery();
        var product=d.product().getId();
        var review=UUID.randomUUID();
        var location=new ReviewObservation.Citation(1,0,"SK_LIB_PERFORMANCE","api/Inbox.java",28);
        when(observations.groups(owner,product,review)).thenReturn(Map.of(new Position(1,0,false),
                new Group("issue",Set.of("issue"),List.of(location),"org/app","a".repeat(40))));
        var choices=api.home(owner,product).path("choices");
        var stamp="";
        for(var s:choices.path("services"))
            if(s.path("id").asText().equals(d.service().getId().toString()))stamp=s.path("stamp").asText();
        var data=obj("finding",obj("review",review,"step",1,"index",0,"text","Late limit"),
                "title","Limit rows","proof","Check query counts","workspace",d.workspace().getId(),
                "workspaceStamp",choices.at("/workspaces/0/stamp"),"service",d.service().getId(),
                "serviceStamp","changed","module",null);
        assertThatThrownBy(()->api.fix(owner,product,cmd("assign-fix",data))).isInstanceOf(ResponseStatusException.class);
        assertNoAssignment(d);
        var command=cmd("assign-fix",data.put("serviceStamp",stamp));
        assertThatThrownBy(()->api.fix(peer,product,command)).isInstanceOf(ResponseStatusException.class);
        var applied=api.fix(owner,product,command);
        assertThat(applied.data().at("/receipts/fix/state").asText()).isEqualTo("assigned");
        assertThat(api.fix(owner,product,command)).isEqualTo(applied);
        assertThat(api.home(owner,product).at("/linkedServices/"+applied.version()+":fix/service").asText())
                .isEqualTo(d.service().getId().toString());
        v=applied.version();
        assertThatThrownBy(()->api.fix(owner,product,cmd("assign-fix",data))).isInstanceOf(ResponseStatusException.class);
        assertThat(milestones.findByWorkspaceIdOrderByCreatedAtAsc(d.workspace().getId())).hasSize(1);
        save("fact",fact().put("topic","delivery").put("kind","observed"));
        save("proof",obj("work",applied.version(),"step","fix","fact",v,"target","one","accept",true,
                "status","fixed","coverage","Only five rows loaded"));
        assertThat(api.home(owner,product).path("outstanding")).isEmpty();
    }
    private Entry approveStep(ObjectNode step){
        save("preview",obj("steps",List.of(step)));
        return save("approve",obj("preview",v,"selected",List.of("s1")));
    }
    @Test void stalePreviewAndApprovalWithoutMilestoneTermsCannotExecute(){
        var d=delivery();
        var old=save("preview",obj("steps",List.of(d.step())));
        save("fact",fact());
        conflict(()->save("approve",obj("preview",old.version(),"selected",List.of("s1"))));

        // Simulate a still-unexpired approval issued before milestone terms were previewed.
        var legacy=approveStep(d.step()).data().deepCopy();
        ((ObjectNode)legacy.at("/steps/0")).remove("expectedMilestone");
        legacy.put("digest",hash(legacy.get("steps")));
        db.update("update journey_entries set body=? where journey_id=? and revision=?",legacy.toString(),j,v);
        conflict(()->save("apply",obj("approval",v)));
        assertNoAssignment(d);
    }
    @Test void recheckWorkspaceOwnerProductAndExclusionsAtExecution(){
        var d=delivery();
        approveStep(d.step());
        var c=cmd("apply",obj("approval",v));
        assertThatThrownBy(()->api.save(peer,j,c)).isInstanceOfSatisfying(ResponseStatusException.class,
                ex->assertThat(ex.getStatusCode().value()).isEqualTo(403));
        var w=d.workspace();
        db.update("update project_workspaces set owner_id=? where id=?",peer.getId(),w.getId());
        assertThatThrownBy(()->api.save(owner,j,c)).isInstanceOfSatisfying(ResponseStatusException.class,
                ex->assertThat(ex.getStatusCode().value()).isEqualTo(403));
        db.update("update project_workspaces set owner_id=? where id=?",owner.getId(),w.getId());
        var other=new ProductProfile();other.setOwner(owner);other.setName("Other product");products.save(other);
        var pack=w.getPackageInstance().getId();
        db.update("update package_instances set product_profile_id=? where id=?",other.getId(),pack);
        assertThatThrownBy(()->api.save(owner,j,c)).isInstanceOfSatisfying(ResponseStatusException.class,
                ex->assertThat(ex.getStatusCode().value()).isEqualTo(403));
        db.update("update package_instances set product_profile_id=? where id=?",d.product().getId(),pack);

        var excluded=new WorkspaceServiceFinding();
        excluded.setWorkspace(w);excluded.setServiceModule(d.service());
        excluded.setRiskThread(risks.findById(d.selected()).orElseThrow());
        excluded.setStatus(WorkspaceServiceFinding.WorkspaceServiceFindingStatus.EXCLUDED);
        scopes.save(excluded);
        conflict(()->api.save(owner,j,c));
        conflict(()->save("preview",obj("steps",List.of(d.step()))));
        assertNoAssignment(d);
        var empty=d.step();empty.putArray("risks");
        approveStep(empty);
        var receipt=save("apply",obj("approval",v)).data().at("/receipts/s1");
        assertThat(receipt.path("milestones")).hasSize(1);
        assertThat(receipt.path("risks")).isEmpty();
        assertThat(scopes.findById(excluded.getId()).orElseThrow().getStatus())
                .isEqualTo(WorkspaceServiceFinding.WorkspaceServiceFindingStatus.EXCLUDED);
        assertThat(risks.findById(d.selected()).orElseThrow().getWorkspace()).isNull();
        assertThat(risks.findById(d.excluded()).orElseThrow().getWorkspace()).isNull();
    }
    @Test void wrongMilestoneReadbackRollsBackEverythingAndRetryCommitsOnce(){
        var d=delivery();
        var review=UUID.randomUUID();
        when(observations.groups(owner,d.product().getId(),review)).thenReturn(Map.of(
                new Position(0,0,true),new Group("retained-summary")));
        var assessment=obj("review",review,"basis","assessment","step",0,"index",0);
        var finding=save("finding",assessment.deepCopy().put("text","File deletion may be interrupted"));
        var step=d.step();
        step.putArray("evidenceRefs").add("e"+finding.version());
        approveStep(step);
        var c=cmd("apply",obj("approval",v));
        doAnswer(call->{
            var response=call.callRealMethod();
            em.flush();
            assertThat(db.update("update milestones set description='Wrong proof' where workspace_id=?",d.workspace().getId())).isOne();
            return response;
        }).doCallRealMethod().when(workspaceApi).createMilestone(eq(owner),eq(d.workspace().getId()),any());
        conflict(()->api.save(owner,j,c));
        assertNoAssignment(d);
        var committed=api.save(owner,j,c);v++;
        assertThat(api.save(owner,j,c)).isEqualTo(committed);
        assertThat(milestones.findByWorkspaceIdOrderByCreatedAtAsc(d.workspace().getId())).hasSize(1);
        assertThat(scopes.findByWorkspaceIdAndServiceModuleIdOrderByUpdatedAtDesc(d.workspace().getId(),d.service().getId())).hasSize(1);
        assertThat(db.queryForObject("select count(*) from package_modules where package_instance_id=?",
                Integer.class,d.workspace().getPackageInstance().getId())).isOne();
        var manual=diy("retry");manual.set("observation",assessment);
        conflict(()->save("preview",obj("steps",List.of(manual))));
        verify(runtime,never()).execute(any(),any(),any());
    }
    @Test void technicalAdviceMustBeCitedAndUseAnOfferedAction(){
        var product=id(save("product",obj("name","Review product")).data(),"product");
        save("goal",goal().put("milestone","Verify the selected fixes"));
        var review=UUID.randomUUID();
        observation(product,review,"key");
        var note=save("finding",obj("review",review,"step",1,"index",0,"text","Slow responses"));
        String ref="e"+note.version();
        var request=obj("task","journey-next","refs",List.of(ref),"confirm",true);
        when(runtime.ready()).thenReturn(true);
        var output=obj("nextAction","prepare-plan","why","Measure first","unknowns",List.of(),
                "suggestedOutcome","Record baseline","evidenceRefs",List.of(ref));
        when(runtime.execute(any(),any(),any()))
                .thenReturn(obj("status","draft","output",output.deepCopy().set("evidenceRefs",JSON.createArrayNode())))
                .thenReturn(obj("status","draft","output",output.deepCopy().put("nextAction","verify")))
                .thenReturn(obj("status","draft","output",output));
        for(int i=0;i<2;i++){
            var command=cmd("assistance",request);
            var rejected=api.assist(owner,j,command);v++;
            assertThat(rejected.path("status").asText()).isEqualTo("unconfirmed");
            assertThat(rejected.has("output")).isFalse();
            assertThat(api.assist(owner,j,command)).isEqualTo(rejected);
        }
        assertThat(api.assist(owner,j,cmd("assistance",request)).path("output")).isEqualTo(output);
        verify(runtime,times(3)).execute(eq("journey-next"),argThat(input ->
                input.at("/scope/milestone").asText().equals("Verify the selected fixes") &&
                input.at("/scope/constraints").asText().contains("no work assigned") &&
                strings(input,"available",6,40).equals(List.of("request-evidence","hold","prepare-plan"))),any());
    }
    @Test void retainedNotesCanInformAdviceButNeverReauthorizePlanning(){
        var product=id(save("product",obj("name","Review product")).data(),"product");
        when(runtime.ready()).thenReturn(true);
        var review=UUID.randomUUID();
        observation(product,review,"key");
        var location=obj("review",review,"step",1,"index",0);
        for(String state:List.of("later","dismissed","open"))
            assertThat(save("triage",location.deepCopy().put("state",state)).data().path("identity").asText()).isEqualTo("key");
        var note=save("finding",location.deepCopy().put("text","Long response time"));
        assertThatThrownBy(()->save("triage",location.deepCopy().put("state","later"))).isInstanceOf(ResponseStatusException.class);
        String ref="e"+note.version();
        save("preview",obj("steps",List.of(diy("time",ref))));
        save("approve",obj("preview",v,"selected",List.of("time")));
        save("apply",obj("approval",v));
        when(observations.groups(owner,product,review)).thenReturn(Map.of());
        var request=obj("task","journey-next","refs",List.of(),"confirm",true);
        assertThatThrownBy(()->api.assist(owner,j,cmd("assistance",request))).isInstanceOf(ResponseStatusException.class);
        request.set("refs",JSON.valueToTree(List.of(ref)));
        conflict(()->api.assist(owner,j,cmd("assistance",request.deepCopy().put("task","journey-plan"))));
        verify(runtime,never()).execute(any(),any(),any());
        when(runtime.execute(any(),any(),any())).thenAnswer(a->{
            ObjectNode input=a.getArgument(1);
            assertThat(input.path("facts")).isEqualTo(JSON.valueToTree(List.of(obj("ref",ref,"kind","accepted-finding","text","Long response time"))));
            assertThat(input.toString()).doesNotContain("prepare-plan","no work assigned",review.toString());
            return obj("status","draft","output",obj("nextAction","verify","why","Slow response",
                    "unknowns",List.of(),"suggestedOutcome","Time the same request","evidenceRefs",List.of(ref)));
        });
        assertThat(api.assist(owner,j,cmd("assistance",request)).path("status").asText()).isEqualTo("draft");
        assertThat(JourneyTasks.needsReview(obj("question","Please provide journey.v1 facts"),true)).isTrue();
        assertThat(JourneyTasks.needsReview(obj("output",obj("why","Check buyer demand")),false)).isFalse();
    }
    @Test void workspaceAndProof(){
        var d=delivery();
        var product=d.product().getId();
        var w=d.workspace();
        var review=UUID.randomUUID();
        observation(product,review,"signed");
        var step=d.step();
        step.set("observation",obj("review",review,"step",1,"index",0));
        step.set("expectedMilestone",obj("title","Unapproved","proof","Unapproved"));
        var draft=obj("steps",List.of(step));
        var preview=save("preview",draft);
        assertThat(preview.data().at("/steps/0/expectedMilestone"))
                .isEqualTo(obj("title",step.get("title"),"proof",step.get("proof")));
        assertThatThrownBy(()->save("approve",obj("preview",v,"selected",List.of()))).isInstanceOf(ResponseStatusException.class);
        var approval=save("approve",obj("preview",v,"selected",List.of("s1")));
        assertNoAssignment(d);
        var c=cmd("apply",obj("approval",v));
        var receipt=api.save(owner,j,c);v++;
        assertThat(api.save(owner,j,c)).isEqualTo(receipt);
        conflict(()->api.save(owner,j,new Command(c.command(),c.version(),"apply",obj("approval",1))));
        assertThat(hash(receipt.data().path("steps"))).isEqualTo(approval.data().path("digest").asText());
        var assigned=receipt.data().at("/receipts/s1");
        var milestonePath="/milestones/"+assigned.at("/milestones/0").asText();
        var status=api.home(owner,product).at(milestonePath);
        var target="/linkedServices/"+receipt.version()+":s1";
        assertThat(api.home(owner,product).at(target+"/module")).isEqualTo(assigned.get("module"));
        var module=UUID.fromString(assigned.path("module").asText());
        db.update("update users set first_name='',last_name='' where id=?",owner.getId());
        db.update("update package_modules set owner_id=? where id=?",owner.getId(),module);
        assertThat(api.home(owner,product).at(target+"/lead").asText()).isEqualTo("You");
        db.update("update package_modules set owner_id=? where id=?",peer.getId(),module);
        assertThat(api.home(owner,product).at(target+"/lead").asText()).isEqualTo("Test Owner");
        db.update("update package_modules set owner_id=null where id=?",module);
        assertThat(api.home(owner,product).at(target+"/lead").isNull()).isTrue();
        db.update("update project_workspaces set owner_id=? where id=?",peer.getId(),w.getId());
        assertThat(api.home(owner,product).at(target).isMissingNode()).isTrue();
        db.update("update project_workspaces set owner_id=? where id=?",owner.getId(),w.getId());
        assertThat(status.path("title").asText()).isEqualTo(step.path("title").asText());
        assertThat(status.path("changed").asBoolean(true)).isFalse();
        assertThat(status.path("status").asText()).isNotBlank();
        assertThat(assigned.path("risks")).isEqualTo(step.path("risks"));
        assertThat(id(assigned,"workspace")).isEqualTo(w.getId());
        assertThat(risks.findById(d.excluded()).orElseThrow().getWorkspace()).isNull();
        assertThat(risks.findById(d.selected()).orElseThrow().getWorkspace().getId()).isEqualTo(w.getId());
        var links=scopes.findByWorkspaceIdAndServiceModuleIdOrderByUpdatedAtDesc(w.getId(),d.service().getId());
        assertThat(links).singleElement().satisfies(link->{
            assertThat(link.getStatus()).isEqualTo(WorkspaceServiceFinding.WorkspaceServiceFindingStatus.INCLUDED);
            assertThat(link.getRiskThread().getId()).isEqualTo(d.selected());
        });
        assertThat(assigned.path("milestones")).hasSize(1);
        var milestone=UUID.fromString(assigned.at("/milestones/0").asText());
        assertThat(milestones.findByWorkspaceIdOrderByCreatedAtAsc(w.getId())).singleElement().satisfies(row->{
            assertThat(row.getId()).isEqualTo(milestone);
            assertThat(row.getTitle()).isEqualTo(step.path("title").asText());
            assertThat(row.getDescription()).isEqualTo(step.path("proof").asText());
        });
        int work=v;
        save("fact",fact().put("topic","recovery"));
        var proof=obj("work",work,"step","s1","target","other","status","fixed","accept",true,"fact",v,"coverage","Sample restore");
        assertThatThrownBy(()->save("proof",proof)).isInstanceOf(ResponseStatusException.class);
        save("proof",proof.put("target","one"));
        assertThat(api.home(owner,product).path("outstanding")).isEmpty();
        save("decision",obj("scopeVersion",api.home(owner,product).at("/releaseScope/version"),
                "outcome","limited-pilot","recovery",work+1,"confirm",true,"reason","Test",
                "limits","5","responder","Founder","exceptions","None","next",LocalDate.now().toString()));
        save("goal",goal().put("revision","two"));
        assertThat(api.home(owner,product).at("/safeSummary/outcome").asText()).isEqualTo("revisit");
        step.remove("observation");step.putArray("risks");
        step.put("title","Another task").put("proof","Another check");
        var existing=save("preview",obj("steps",List.of(step)));
        assertThat(existing.data().at("/steps/0/createMilestone").booleanValue()).isFalse();
        assertThat(existing.data().at("/steps/0").has("expectedMilestone")).isFalse();
        save("approve",obj("preview",v,"selected",List.of("s1")));
        var reused=save("apply",obj("approval",v)).data().at("/receipts/s1");
        assertThat(reused.get("module")).isEqualTo(assigned.get("module"));
        assertThat(reused.path("milestones")).isEmpty();
        assertThat(reused.path("risks")).isEmpty();
        assertThat(milestones.findByWorkspaceIdOrderByCreatedAtAsc(w.getId())).singleElement().satisfies(row->{
            assertThat(row.getId()).isEqualTo(milestone);
            assertThat(row.getTitle()).isEqualTo("Confirm recovery");
            assertThat(row.getDescription()).isEqualTo("Rehearse interrupted deletion");
        });
        assertThat(risks.findById(d.excluded()).orElseThrow().getWorkspace()).isNull();
        assertThat(api.save(owner,j,c)).isEqualTo(receipt);
        verify(runtime,never()).execute(any(),any(),any());
    }
    UUID risk(ProductProfile profile,ServiceModule module){
        var risk=new ScannerRiskThread();risk.setProductProfile(profile);risk.setRecommendedModule(module);
        risk.setTitle("Interrupted deletion");risk.setDescription("Confirm recovery");risk.setFingerprint(UUID.randomUUID().toString());
        return risks.save(risk).getId();
    }
}
