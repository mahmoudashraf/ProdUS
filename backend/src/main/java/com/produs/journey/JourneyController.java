package com.produs.journey;

import com.fasterxml.jackson.databind.node.ObjectNode;
import com.produs.entity.User;
import com.produs.product.ProductProfile;
import com.produs.product.ProductProfileController;
import jakarta.persistence.EntityManager;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import java.time.LocalDate;
import java.util.*;
import static com.produs.journey.JourneyData.*;
import static com.produs.journey.JourneyStore.*;

@RestController @RequiredArgsConstructor
@RequestMapping("/api/journeys")
public class JourneyController {
    private final JourneyStore store;
    private final JourneyWork work;
    private final JourneyHelp help;
    private final JourneyTasks tasks;
    private final JourneyRuntime runtime;
    private final ProductProfileController products;
    private final EntityManager em;
    private final JdbcTemplate db;

    @GetMapping("/capabilities")
    public ObjectNode capabilities(@AuthenticationPrincipal User user){
        var f=store.flags;
        boolean enabled=user!=null&&user.getId()!=null&&f.isEnabled();
        boolean drafts=enabled&&user.getRole()==User.UserRole.PRODUCT_OWNER&&f.isDrafts();
        return obj("enabled",enabled,"drafts",drafts,"help",enabled&&f.isHelp(),
                "execution",drafts&&f.isExecution(),"assistance",drafts&&runtime.ready(),
                "reassessment",drafts&&f.isReassessment());
    }
    @GetMapping @Transactional
    public ObjectNode home(@AuthenticationPrincipal User u,@RequestParam(required=false) UUID product){
        var id=store.lookup(u,product,false);
        ObjectNode response=obj("id",id,"product",product,"flags",capabilities(u),"version",0,"entries",List.of());
        if(product!=null)response.put("name",db.queryForObject("select name from product_profiles where id=? and owner_id=?",String.class,product,u.getId()));
        if(store.flags.isHelp())response.set("offers",JSON.valueToTree(help.offers(u)));
        if(id==null)return response;
        var j=store.lock(u,id);
        response.put("optedOut",JourneyTasks.optedOut(j));
        response.put("version",j.version()).put("next",ValidationRules.next(j));
        var history=JSON.createArrayNode();
        for(var e:j.entries()){
            var row=(ObjectNode)JSON.valueToTree(e);
            if(e.kind().equals("assistance")&&(!response.at("/flags/assistance").asBoolean()||
                    j.changedSince(e.version(),"preference")||JourneyTasks.optedOut(j)||
                    !Objects.equals(store.flags.getRelease(),e.data().path("release").textValue())||
                    !Objects.equals(store.flags.getTaskHash(),e.data().path("taskHash").textValue()))){
                row.set("data",obj("status","stale","task",e.data().path("task")));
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
        var decision=j.last("decision");
        if(decision!=null){
            boolean changed=j.changedSince(decision.version(),"goal","fact","apply","proof","result","costs","start","followup","finding");
            response.set("safeSummary",obj("asOf",decision.time(),"outcome",changed?"revisit":decision.data().path("outcome").asText(),
                    "releaseVerified",false));
            var reminder=j.last("reminder");
            boolean on=reminder!=null&&reminder.version()>decision.version()?reminder.data().path("enabled").asBoolean():decision.data().path("reminder").asBoolean();
            if(on&&!j.changedSince(decision.version(),"goal","followup"))response.put("reminder",decision.data().path("next").asText());
        }
        return response;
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
        var d=c.data();
        allow(store.flags.isDrafts()||"cancel".equals(c.kind()));
        var result=switch(c.kind()){
            case "finding" -> work.accepted(u,j,d);
            case "preference" -> {
                check(d.path("optedOut").isBoolean());yield obj("optedOut",d.get("optedOut"));
            }
            case "goal" -> ValidationRules.goal(d);
            case "fact" -> ValidationRules.fact(d);
            case "guide" -> {
                var questions=strings(d,"guide",12,300);check(!questions.isEmpty());yield obj("guide",questions);
            }
            case "experiment" -> ValidationRules.experiment(d);
            case "restore" -> {
                var entry=j.at(num(d,"version",1,j.version()),one(d,"kind","experiment","guide","goal"));
                yield obj("kind",entry.kind(),"draft",entry.data(),"from",entry.version());
            }
            case "start" -> {
                var test=j.latest("experiment");
                current(num(d,"version",1,j.version())==test.version()&&!j.changedSince(test.version(),"goal","start"));
                var start=LocalDate.now();
                yield obj("spec",test.data(),"start",start.toString(),"end",start.plusDays(test.data().get("days").asInt()-1).toString(),
                        "version",test.version());
            }
            case "result" -> ValidationRules.result(j,d);
            case "costs" -> ValidationRules.costs(d);
            case "decision" -> ValidationRules.decision(j,d);
            case "followup" -> ValidationRules.followUp(j,d);
            case "reminder" -> {
                var decision=j.latest("decision");
                current(!j.changedSince(decision.version(),"goal","followup"));
                check(d.path("enabled").isBoolean());
                yield obj("enabled",d.get("enabled"),"decision",decision.version());
            }
            case "proof" -> ValidationRules.proof(j,d);
            case "preview" -> work.preview(u,j,d);
            case "approve" -> {allow(store.flags.isExecution());yield work.approve(j,d);}
            case "cancel" -> {
                current(j.latest("approve").version()==j.version()); yield obj("approval",j.version());
            }
            case "apply" -> {allow(store.flags.isExecution());yield work.apply(u,j,d);}
            case "product" -> {
                check(j.product()==null);
                var product=products.create(u,new ProductProfileController.ProductProfileRequest(
                        text(d,"name",120),j.latest("goal").data().path("goal").asText(),ProductProfile.BusinessStage.IDEA,
                        null,null,null,null));
                em.flush();store.attach(j,product.id());
                yield obj("product",product.id());
            }
            case "brief","send","response" -> help.execute(u,j,c);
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
    @GetMapping("/inbox")
    public List<ObjectNode> inbox(@AuthenticationPrincipal User u){return help.inbox(u);}
    @PostMapping("/inbox/{id}")
    public ObjectNode reply(@AuthenticationPrincipal User u,@PathVariable UUID id,@RequestBody ObjectNode d){return help.reply(u,id,d);}
    @PostMapping("/offers")
    public ObjectNode publish(@AuthenticationPrincipal User u,@RequestBody ObjectNode d){return help.publish(u,d);}
}
