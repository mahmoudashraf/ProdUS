package com.produs.journey;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.produs.entity.User;
import com.produs.review.ReviewObservation;
import com.produs.review.ReviewObservation.Position;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;

import java.util.*;
import static com.produs.journey.JourneyData.*;
import static com.produs.journey.JourneyStore.*;

/** Owner-only read model. Suggestions are never journal findings until the owner acts. */
@Service @RequiredArgsConstructor
class ImprovementOverview {
    private final JourneyStore store;
    private final JourneyWork work;
    private final ReleaseScope release;
    private final JourneyTasks tasks;
    private final JourneyRuntime runtime;
    private final TransactionTemplate tx;
    private final JdbcTemplate db;

    record Item(String identity, ObjectNode location, JsonNode finding, Integer accepted) {
        int rank() {
            int priority = switch (finding.path("priority").asText()) {
                case "high" -> 0;
                case "medium" -> 1;
                default -> 2;
            };
            return 4 * priority + (accepted == null ? 2 : 0)
                    + ("high".equals(finding.path("confidence").asText()) ? 0 : 1);
        }
        ObjectNode fact(int index) {
            var summary = obj("title",finding.get("title"),"impact",finding.get("impact"),
                    "priority",finding.get("priority"),"confidence",finding.get("confidence"),
                    "check",finding.get("verify"));
            return obj("ref","e"+index,"kind",accepted==null?"ai-inferred":"accepted-finding",
                    "text",summary.toString());
        }
    }

    static List<Item> candidates(Journal j,List<Map<String,Object>> reports) {
        var seen=JourneyWork.appliedIdentities(j);
        var notes = new HashMap<String,Integer>();
        var triage = new HashMap<String,String>();
        for(var e:j.entries()) {
            var d=e.data();
            switch(e.kind()) {
                case "goal" -> { notes.clear(); triage.clear(); }
                case "triage" -> triage.put(d.path("identity").asText(),d.path("state").asText());
                case "finding" -> notes.put(d.path("identity").asText(),e.version());
            }
        }
        var items=new ArrayList<Item>();
        for(var report:reports) {
            var groups=ReviewObservation.savedGroups(j.product(),report);
            if(groups.isEmpty())continue;
            JsonNode turns=JSON.valueToTree(report.get("sourceUpdates"));
            for(int step=0;step<turns.size();step++) {
                var turn=turns.get(step);
                for(int i=0;i<turn.path("findings").size();i++) {
                    var group=groups.get(new Position(step,i,false));
                    if(group==null || group.citations().isEmpty() || !Collections.disjoint(seen,group.aliases()))continue;
                    seen.addAll(group.aliases());
                    var key=group.identity();
                    var finding=turn.path("findings").get(i);
                    if(!key.equals(turn.path("identities").path(i).asText())
                            || !ReviewObservation.canVerifyTopic(turn.path("topic").asText())
                            || !"open".equals(triage.getOrDefault(key,"open")))continue;
                    items.add(new Item(key,obj("review",report.get("ref"),"step",step,"index",i),
                            finding,notes.get(key)));
                }
            }
        }
        items.sort(Comparator.comparingInt(Item::rank));
        return items;
    }

    // One bounded, versioned question about the strongest unassigned findings. Never
    // disclose source locations, provider identities, raw reports or workspace records.
    record Snapshot(List<String> ids,String fingerprint,ObjectNode input) {}
    Snapshot snapshot(Journal j,List<Map<String,Object>> reports,JsonNode scope) {
        var all=candidates(j,reports);
        var items=all.stream().limit(3).toList();
        var ids=all.stream().map(Item::identity).toList();
        if(items.isEmpty() || scope.path("blockers").asInt()>0 || JourneyOutcomes.stopped(j)
                || !store.flags.isDrafts() || JourneyTasks.optedOut(j) || !runtime.ready())
            return new Snapshot(ids,null,null);
        var goal=j.last("goal");
        var facts=new ArrayList<ObjectNode>();
        for(var item:items)facts.add(item.fact(facts.size()+1));
        var allowed=new ArrayList<>(List.of("request-evidence","hold"));
        if(items.stream().anyMatch(i->i.accepted()!=null))allowed.add("prepare-plan");
        var input=obj("contract","journey.v1","decisionRef","priority-"+j.version(),
                "goal","Which technical finding should I review first and what should I check? "
                        +(goal==null?"":goal.data().path("goal").asText()),
                "scope",obj("audience","Product owner","milestone",goal==null?"Review suggested fixes":goal.data().path("milestone").asText(),
                        "constraints","Choose one unassigned item. Cite only that item. AI-inferred items are unconfirmed. "
                                +"Ask for evidence before planning those. No release decision, assignment or verification."),
                "facts",facts,"available",allowed,"lastEffects",List.of());
        var fingerprint=hash(List.of("overview-v1",store.flags.getRelease(),store.flags.getTaskHash(),
                j.product(),j.owner(),scope.path("version"),ids,input));
        return new Snapshot(ids,fingerprint,input);
    }

    void describe(Journal j,List<Map<String,Object>> reports,ObjectNode response) {
        if(reports.isEmpty() || JourneyOutcomes.stopped(j))return;
        var scope=response.has("releaseScope")?response.path("releaseScope"):release.snapshot(j);
        var view=snapshot(j,reports,scope);
        var section=response.putObject("improvement");
        section.set("candidates",JSON.valueToTree(view.ids()));
        if(view.fingerprint()==null)return;
        section.set("shortlist",JSON.valueToTree(view.ids().stream().limit(3).toList()));
        section.put("snapshot",view.fingerprint());
        if(j.id()!=null) {
            var previous=db.query("""
                    select status,result,created_ms from journey_attempts where journey_id=? and fingerprint=?
                    order by created_ms desc limit 1
                    """,(r,i)->r.getString(2)!=null?read(r.getString(2)):
                    obj("status",r.getLong(3)<now()-180000?"unconfirmed":"pending"),j.id(),view.fingerprint());
            if(!previous.isEmpty())section.set("advice",previous.getFirst());
        }
    }

    record Request(UUID command,String snapshot,boolean confirm) {}
    private Snapshot load(User owner,Journal j) {
        return snapshot(j,work.productFindings(owner,j.product(),obj()),release.snapshot(j));
    }

    static ObjectNode validate(Snapshot view,ObjectNode answer) {
        if("input-required".equals(answer.path("status").asText()) && !JourneyTasks.needsReview(answer,true))
            return obj("status","question","question",text(answer,"question",2000));
        check("draft".equals(answer.path("status").asText()) && !JourneyTasks.needsReview(answer,true));
        var output=(ObjectNode)answer.get("output");
        var refs=view.input().path("facts").findValuesAsText("ref");
        JourneyTasks.validate("journey-next",output,refs);
        var cited=strings(output,"evidenceRefs",1,20);
        check(cited.size()==1);
        int pick=refs.indexOf(cited.getFirst());
        var action=output.path("nextAction").asText();
        check(strings(view.input(),"available",3,30).contains(action));
        if(action.equals("prepare-plan"))
            check("accepted-finding".equals(view.input().path("facts").get(pick).path("kind").asText()));
        return obj("status","draft","finding",view.ids().get(pick),"why",output.get("why"),
                "outcome",output.get("suggestedOutcome"),"unknowns",output.get("unknowns"));
    }

    ObjectNode ask(User owner,UUID product,Request request) {
        check(request!=null && request.confirm() && request.command()!=null && request.snapshot()!=null);
        record Start(UUID id,Snapshot snapshot,ObjectNode previous) {}
        var start=tx.execute(s->{
            var j=store.lock(owner,store.lookup(owner,product,true));
            var view=load(owner,j);
            current(request.snapshot().equals(view.fingerprint()) && view.input().toString().length()<=24000);
            var previous=db.query("select fingerprint,result from journey_attempts where journey_id=? and trigger_id=?",
                    (r,i)->{
                        current(view.fingerprint().equals(r.getString(1)));
                        return r.getString(2)==null?obj("status","pending"):read(r.getString(2));
                    },j.id(),request.command());
            if(!previous.isEmpty())return new Start(j.id(),view,previous.getFirst());
            // Concurrent tabs can independently open the same saved recommendation.
            var cached=db.query("""
                    select result from journey_attempts where journey_id=? and fingerprint=?
                      and status in ('draft','question') order by created_ms desc limit 1
                    """,(r,i)->read(r.getString(1)),j.id(),view.fingerprint());
            if(!cached.isEmpty())return new Start(j.id(),view,cached.getFirst());
            tasks.reserveAllowance(j,request.command(),view.fingerprint());
            return new Start(j.id(),view,null);
        });
        if(start.previous()!=null)return start.previous();
        ObjectNode result;
        try {
            result=validate(start.snapshot(),runtime.execute("journey-next",start.snapshot().input(),request.command()));
        } catch(RuntimeException invalid) {
            result=obj("status","unconfirmed");
        }
        var answer=result;
        return tx.execute(s->{
            var j=store.lock(owner,start.id());
            var stored=request.snapshot().equals(load(owner,j).fingerprint())?answer:obj("status","stale");
            current(db.update("update journey_attempts set status=?,result=? where journey_id=? and trigger_id=? and status='pending'",
                    stored.path("status").asText(),stored.toString(),j.id(),request.command())==1);
            return stored;
        });
    }
}
