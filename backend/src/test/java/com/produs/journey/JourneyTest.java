package com.produs.journey;

import com.fasterxml.jackson.databind.node.ObjectNode;
import com.produs.entity.User;
import com.produs.repository.UserRepository;
import com.produs.review.ReviewObservation;
import com.produs.service.S3Service;
import com.produs.catalog.*;
import com.produs.experts.*;
import com.produs.packages.*;
import com.produs.product.*;
import com.produs.scanner.*;
import com.produs.workspace.*;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.mock.mockito.MockBean;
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
        "produs.journey.help=true","produs.journey.max-daily-starts=3","produs.journey.release=local",
        "produs.journey.task-hash=local-hash","produs.journey.reassessment=true"})
@ActiveProfiles("test")
@Sql(scripts="/db/changelog/V048__owner_journey.sql",executionPhase=Sql.ExecutionPhase.BEFORE_TEST_CLASS)
class JourneyTest {
    @Autowired JourneyController api;
    @Autowired UserRepository users;
    @Autowired ProjectWorkspaceRepository workspaces;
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
    private ObjectNode test(){return obj("buyer","Studio lead","offer","File help","channel","Direct","metric","Paid",
            "denominator",8,"threshold",2,"days",14,"effort","Two hours","fallback","Revise","guide",List.of("Who pays?"));}
    private ObjectNode fact(){return obj("source","Customer interview","kind","observed","direction","supports","text","Uses email",
            "topic","alternative","limits","One buyer","date",LocalDate.now().toString());}
    @Test void withoutCodeOrAi(){
        assertThatThrownBy(()->api.save(peer,j,cmd("fact",fact()))).isInstanceOf(ResponseStatusException.class);
        save("fact",fact());save("experiment",test());save("start",obj("version",v));
        var result=obj("baseline",v,"reached",2,"converted",0,"notes","Likes it","date",LocalDate.now().toString());
        assertThat(save("result",result).data().path("status").asText()).isEqualTo("incomplete");
        assertThat(save("result",result.put("reached",8)).data().path("status").asText()).isEqualTo("revisit-offer");
        assertThat(save("result",result.put("converted",2)).data().path("status").asText()).isEqualTo("limited-trial");
        assertThatThrownBy(()->save("result",result.put("converted",9))).isInstanceOf(ResponseStatusException.class);
        assertThat(api.home(owner,null).path("next").asText()).contains("small pilot");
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
        save("dismiss",obj("version",v));save("experiment",test());
        var old=v;save("experiment",test().put("buyer","Changed"));save("restore",obj("version",old,"kind","experiment"));
        verify(runtime,times(3)).execute(any(),any(),any());
    }
    @Test void buyerTaskUsesOnlyTheCurrentTestAndSelectedFacts(){
        when(runtime.ready()).thenReturn(true);
        save("fact",fact().put("topic","operations").put("text","Private time log"));
        save("experiment",test());save("start",obj("version",v));
        save("result",obj("baseline",v,"reached",2,"converted",0,"notes","Likes it","date",LocalDate.now().toString()));
        var req=obj("task","journey-interpret","refs",List.of("e2","e5"),"confirm",true);
        assertThatThrownBy(()->api.assist(owner,j,cmd("assistance",req))).isInstanceOf(ResponseStatusException.class);
        req.set("refs",JSON.valueToTree(List.of("e5")));
        var c=cmd("assistance",req);
        when(runtime.execute(any(),any(),any())).thenAnswer(a->{
            ObjectNode input=a.getArgument(1);
            assertThat(input.toString()).contains("Studio lead","incomplete").doesNotContain("Private time log","prepare-plan");
            return obj("status","draft","output",obj("nextAction","request-evidence","why","Incomplete test",
                    "unknowns",List.of("Unreached"),"suggestedOutcome","Reach the remaining buyers","evidenceRefs",List.of("e5")));
        });
        var response=api.assist(owner,j,c);v++;
        assertThat(response.at("/output/why").asText()).isEqualTo("Incomplete test");
        assertThat(api.home(owner,null).at("/entries/5/data/output/why").asText()).isEqualTo("Incomplete test");
        assertThat(api.assist(owner,j,c)).isEqualTo(response);
        assertThatThrownBy(()->api.assist(peer,j,c)).isInstanceOf(ResponseStatusException.class);
        save("preference",obj("optedOut",true));
        assertThat(api.home(owner,null).at("/entries/5/data").has("output")).isFalse();
        assertThat(api.home(owner,null).path("next").asText()).contains("incomplete");
        assertThatThrownBy(()->api.save(owner,j,c)).isInstanceOf(ResponseStatusException.class);
        assertThatThrownBy(()->api.assist(owner,j,c)).isInstanceOf(ResponseStatusException.class);
        save("preference",obj("optedOut",false));
        assertThatThrownBy(()->api.assist(owner,j,c)).isInstanceOf(ResponseStatusException.class);
        verify(runtime,times(1)).execute(any(),any(),any());
    }
    @Test void planOnlyUsesAcceptedFindingsAndRechecksBeforeExecution(){
        var product=id(save("product",obj("name","Existing product")).data(),"product");
        when(runtime.ready()).thenReturn(true);
        UUID review=UUID.randomUUID();
        when(observations.identity(owner,product,review,1,0)).thenReturn("pinned");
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
        when(observations.identity(owner,product,review,1,0)).thenReturn("changed");
        assertThatThrownBy(()->save("apply",obj("approval",v))).isInstanceOf(ResponseStatusException.class);
        assertThat(api.home(owner,product).path("outstanding")).isEmpty();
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
    @Test void specialistKeepsInboxButHasNoOwnerActions(){
        when(runtime.ready()).thenReturn(true);
        peer.setRole(User.UserRole.SPECIALIST);
        var flags=api.capabilities(peer);
        assertThat(flags.path("help").asBoolean()).isTrue();
        for(String key:List.of("drafts","assistance","execution","reassessment")){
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
    @Test void busyMonthIsNotHiddenByGoodAverageOrCarriedToNewScope(){
        var costs=obj("currency","USD","basis","forecast","period","December","sources","Estimate","exclusions","Tax",
                "customers",20,"price",4900,"fixed",10000,"variable",800,"shared",240,"minutes",45,"capacity",1200,
                "hourly",3000,"stressMinutes",90);
        save("costs",costs);
        assertThat(api.home(owner,null).path("next").asText()).contains("Estimate","busy month");
        save("costs",costs.put("stressVariable",1400));
        assertThat(api.home(owner,null).path("next").asText()).contains("Plan","busy month");
        save("goal",goal().put("revision","two"));
        assertThat(api.home(owner,null).path("next").asText()).contains("assumption");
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
        save("goal",goal().put("revision","two"));
        assertThatThrownBy(()->save("followup",log)).isInstanceOf(ResponseStatusException.class);
    }
    @Test void workspaceAndProof(){
        seed.seedCoreCatalog();
        UUID product=id(save("product",obj("name","Pilot")).data(),"product");
        var profile=products.findById(product).orElseThrow();
        var pack=new PackageInstance();pack.setProductProfile(profile);pack.setOwner(owner);pack.setName("Delivery");packages.save(pack);
        var w=new ProjectWorkspace();w.setPackageInstance(pack);w.setOwner(owner);w.setName("Pilot");workspaces.save(w);
        var service=modules.findAll().stream().filter(m->m.isActive()&&m.isVisible()).findFirst().orElseThrow();
        var selected=risk(profile,service);var excluded=risk(profile,service);
        var review=UUID.randomUUID();
        when(observations.identity(owner,product,review,1,0)).thenReturn("signed");
        var step=obj("ref","s1","kind","fix","title","Confirm recovery","proof","Rehearsal","route","workspace",
                "dependsOn",List.of(),"evidenceRefs",List.of(),"assignee","Me","workspace",w.getId(),"service",service.getId(),
                "observation",obj("review",review,"step",1,"index",0),"risks",List.of(selected));
        var draft=obj("steps",List.of(step));
        save("preview",draft);
        assertThatThrownBy(()->save("approve",obj("preview",v,"selected",List.of()))).isInstanceOf(ResponseStatusException.class);
        save("approve",obj("preview",v,"selected",List.of("s1")));
        var c=cmd("apply",obj("approval",v));
        var receipt=api.save(owner,j,c);v++;
        assertThat(api.save(owner,j,c)).isEqualTo(receipt);
        assertThat(risks.findById(excluded).orElseThrow().getWorkspace()).isNull();
        assertThat(receipt.data().at("/receipts/s1/milestones")).hasSize(1);
        assertThat(db.queryForObject("select count(*) from milestones where workspace_id=?",Integer.class,w.getId())).isOne();
        int work=v;
        save("fact",fact().put("topic","recovery"));
        var proof=obj("work",work,"step","s1","target","other","status","fixed","accept",true,"fact",v,"coverage","Sample restore");
        assertThatThrownBy(()->save("proof",proof)).isInstanceOf(ResponseStatusException.class);
        save("proof",proof.put("target","one"));
        assertThat(api.home(owner,product).path("outstanding")).isEmpty();
        save("decision",obj("outcome","limited-pilot","recovery",work+1,"confirm",true,"reason","Test",
                "limits","5","responder","Founder","exceptions","None","next",LocalDate.now().toString()));
        save("goal",goal().put("revision","two"));
        assertThat(api.home(owner,product).at("/safeSummary/outcome").asText()).isEqualTo("revisit");
        step.remove("observation");step.putArray("risks");
        save("preview",obj("steps",List.of(step))); save("approve",obj("preview",v,"selected",List.of("s1")));
        save("apply",obj("approval",v));
        assertThat(risks.findById(excluded).orElseThrow().getWorkspace()).isNull();
    }
    UUID risk(ProductProfile profile,ServiceModule module){
        var risk=new ScannerRiskThread();risk.setProductProfile(profile);risk.setRecommendedModule(module);
        risk.setTitle("Interrupted deletion");risk.setDescription("Confirm recovery");risk.setFingerprint(UUID.randomUUID().toString());
        return risks.save(risk).getId();
    }
}
