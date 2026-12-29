package com.produs.journey;

import com.fasterxml.jackson.databind.node.ObjectNode;
import com.produs.entity.User;
import com.produs.product.ProductProfile;
import com.produs.product.ProductProfileController;
import com.produs.review.EngageHistory;
import jakarta.persistence.EntityManager;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import java.util.*;
import static com.produs.journey.JourneyData.*;
import static com.produs.journey.JourneyStore.*;

@RestController @RequiredArgsConstructor
@RequestMapping("/api/journeys")
public class JourneyController {
    private final JourneyStore store;
    private final JourneyWork work;
    private final ReleaseScope release;
    private final JourneyHelp help;
    private final JourneyTasks tasks;
    private final ImprovementOverview improvement;
    private final JourneyRuntime runtime;
    private final EngageHistory conversations;
    private final ProductProfileController products;
    private final EntityManager em;
    private final JdbcTemplate db;

    @GetMapping("/capabilities")
    public ObjectNode capabilities(@AuthenticationPrincipal User user){
        var f=store.flags;
        boolean enabled=user!=null&&user.getId()!=null&&f.isEnabled();
        boolean drafts=enabled&&user.getRole()==User.UserRole.PRODUCT_OWNER&&f.isDrafts();
        return obj("assignments",user!=null,"portfolio",user!=null&&user.getRole()==User.UserRole.PRODUCT_OWNER,"enabled",enabled,"drafts",drafts,"help",enabled&&f.isHelp(),
                "execution",drafts&&f.isExecution(),"assistance",drafts&&runtime.ready(),
                "assessment",drafts&&runtime.ready()&&f.isAssessment(),"reassessment",false);
    }
    @GetMapping @Transactional
    public ObjectNode home(@AuthenticationPrincipal User u,@RequestParam(required=false) UUID product){
        var id=store.lookup(u,product,false);
        ObjectNode response=obj("id",id,"product",product,"flags",capabilities(u),"version",0,"entries",List.of());
        if(product!=null)response.put("name",db.queryForObject("select name from product_profiles where id=? and owner_id=?",String.class,product,u.getId()));
        if(conversations.available(u,product))response.put("hasConversation",true);
        if(conversations.repositoryChat(u,product))response.put("repositoryChat",true);
        if(store.flags.isHelp())response.set("offers",JSON.valueToTree(help.offers(u)));
        var reports=product==null?List.<Map<String,Object>>of():work.productFindings(u,product,response);
        var j=id==null?new Journal(null,u.getId(),product,0,List.of()):store.lock(u,id);
        // An overview request reserves a metered attempt, not an owner goal.
        if(j.version()==0){
            response.putNull("id");
            if(!reports.isEmpty())response.set("choices",work.choices(j));
            improvement.describe(j,reports,response);
            return response;
        }
        response.put("optedOut",JourneyTasks.optedOut(j));
        response.put("version",j.version()).put("next",ValidationRules.next(j));
        var history=JSON.createArrayNode();
        var findings=work.findings(u,j);
        for(var e:j.entries()){
            var row=(ObjectNode)JSON.valueToTree(e);
            if(e.kind().equals("finding")){
                boolean eligible=findings.eligible(e);
                ((ObjectNode)row.get("data")).put("planningEligible",eligible)
                        .put("adviceEligible",eligible||findings.adviceOnly(e));
            }
            if(e.kind().equals("assistance")&&(
                    ("journey-assess".equals(e.data().path("task").asText())&&!store.flags.isAssessment())||!response.at("/flags/assistance").asBoolean()||
                    j.changedSince(e.version(),"preference")||JourneyTasks.optedOut(j)||
                    !Objects.equals(store.flags.getRelease(),e.data().path("release").textValue())||
                    !Objects.equals(store.flags.getTaskHash(),e.data().path("taskHash").textValue()))){
                row.set("data",obj("status","stale","task",e.data().path("task")));
            } else if(e.kind().equals("assistance") && JourneyTasks.needsReview(e.data(),
                    "journey-next".equals(e.data().path("task").asText()) && JourneyTasks.technical(j))){
                ((ObjectNode)row.get("data")).put("needsReview",true);
            }
            history.add(row);
        }
        response.set("entries",history);
        var recovery=ValidationRules.latestRecovery(j);
        if(recovery!=null)response.set("recovery",obj("version",recovery.version(),"confirmed",ValidationRules.recovered(recovery)));
        response.set("outstanding",JSON.valueToTree(ValidationRules.outstanding(j)));
        response.set("activity",JSON.valueToTree(tasks.activity(j)));
        response.set("briefs",JSON.valueToTree(help.sent(j)));
        response.set("choices",work.choices(j));
        response.set("milestones",work.linkedMilestones(j));
        response.set("linkedServices",work.linkedServices(j));
        JourneyOutcomes.summarize(j,response);
        release.describe(j,response);
        improvement.describe(j,reports,response);
        return response;
    }
    @PostMapping("/products/{product}/prioritize")
    public ObjectNode prioritize(@AuthenticationPrincipal User owner,@PathVariable UUID product,
                                 @RequestBody ImprovementOverview.Request request) {
        return improvement.ask(owner,product,request);
    }
    @PostMapping @Transactional
    public ObjectNode open(@AuthenticationPrincipal User u,@RequestParam(required=false) UUID product,@RequestBody Command c){
        check(c!=null&&"goal".equals(c.kind()));
        var journey=store.lookup(u,product,true);
        return obj("id",journey,"entry",save(u,journey,c));
    }
    @PostMapping("/{journey}") @Transactional
    public Entry save(@AuthenticationPrincipal User u,@PathVariable UUID journey,@RequestBody Command c){
        var j=store.lock(u,journey);
        check(c!=null&&!"assistance".equals(c.kind()));
        var previous=store.replay(j,c);
        if(previous!=null)return previous;
        // Closing does not erase receipts or remove the right to decline a pending request.
        if(JourneyOutcomes.stopped(j)) current(Set.of("goal","preference").contains(c.kind())
                || "response".equals(c.kind()) && Set.of("decline","cancel").contains(c.data().path("action").asText()));
        var d=c.data();
        allow(store.flags.isDrafts()||"cancel".equals(c.kind()));
        var result=switch(c.kind()){
            case "finding" -> work.findings(u,j).accepted(d);
            case "triage" -> work.findings(u,j).triage(d);
            case "preference" -> {
                check(d.path("optedOut").isBoolean());yield obj("optedOut",d.get("optedOut"));
            }
            case "goal" -> ValidationRules.goal(d);
            case "fact" -> release.fact(j,d);
            case "guide" -> {
                var questions=strings(d,"guide",12,300);check(!questions.isEmpty());yield obj("guide",questions);
            }
            case "restore" -> {
                var entry=j.at(num(d,"version",1,j.version()),one(d,"kind","guide","goal"));
                yield obj("kind",entry.kind(),"draft",entry.data(),"from",entry.version());
            }
            case "decision" -> release.decide(j,d);
            case "followup" -> ValidationRules.followUp(j,d);
            case "reminder" -> {
                var decision=j.latest("decision");
                current(!j.changedSince(decision.version(),"goal","followup"));
                check(d.path("enabled").isBoolean());
                yield obj("enabled",d.get("enabled"),"decision",decision.version());
            }
            case "proof" -> release.proof(j,d.has("review") ? work.acceptCheck(u,j,d) : ValidationRules.proof(j,d));
            case "preview" -> work.preview(u,j,d);
            case "approve" -> {allow(store.flags.isExecution());yield work.approve(u,j,d);}
            case "cancel" -> {
                current(j.latest("approve").version()==j.version()); yield obj("approval",j.version());
            }
            case "apply" -> {allow(store.flags.isExecution());yield work.apply(u,j,d);}
            case "product" -> {
                check(j.product()==null);
                var product=products.create(u,new ProductProfileController.ProductProfileRequest(
                        text(d,"name",120),j.latest("goal").data().path("goal").asText(),ProductProfile.BusinessStage.PROTOTYPE,
                        null,null,d.path("repositoryUrl").textValue(),null,
                        d.hasNonNull("verification") ? id(d,"verification") : null,null,null));
                em.flush();store.attach(j,product.id());
                yield obj("product",product.id());
            }
            case "brief","send","response" -> help.execute(u,j,c);
            case "keep" -> {
                var e=j.at(num(d,"version",1,j.version()),"assistance");
                current(e.version()==j.version() && "draft".equals(e.data().path("status").asText())
                        && "journey-assess".equals(e.data().path("task").asText()) && !JourneyTasks.optedOut(j)
                        && Set.of("demand","alternative").contains(e.data().path("topic").asText())
                        && store.flags.isAssessment() && runtime.ready()
                        && Objects.equals(store.flags.getRelease(),e.data().path("release").asText())
                        && Objects.equals(store.flags.getTaskHash(),e.data().path("taskHash").asText()));
                yield obj("version",e.version(),"topic",e.data().path("topic"),"nextStep",text(d,"nextStep",1600));
            }
            case "dismiss" -> {
                var e=j.at(num(d,"version",1,j.version()),"assistance");
                yield obj("version",e.version());
            }
            default -> throw bad();
        };
        return store.append(j,c,result);
    }
    @PostMapping("/{journey}/assist")
    public ObjectNode assist(@AuthenticationPrincipal User u,@PathVariable UUID journey,@RequestBody Command c){
        return tasks.execute(u,journey,c);
    }
    @PostMapping("/products/{product}/fix") @Transactional
    public Entry fix(@AuthenticationPrincipal User owner,@PathVariable UUID product,@RequestBody Command command) {
        return new FindingFix(store,work).assign(owner,product,command);
    }
    @GetMapping("/inbox")
    public List<ObjectNode> inbox(@AuthenticationPrincipal User u){return help.inbox(u);}
    @PostMapping("/inbox/{id}")
    public ObjectNode reply(@AuthenticationPrincipal User u,@PathVariable UUID id,@RequestBody ObjectNode d){return help.reply(u,id,d);}
    @GetMapping("/offers/me")
    public ObjectNode ownOffer(@AuthenticationPrincipal User u){return help.mine(u);}
    @PostMapping("/offers")
    public ObjectNode publish(@AuthenticationPrincipal User u,@RequestBody ObjectNode d){return help.publish(u,d);}
}
