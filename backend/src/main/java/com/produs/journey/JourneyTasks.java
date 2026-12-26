package com.produs.journey;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.produs.entity.User;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;
import java.time.*;
import java.util.*;
import static com.produs.journey.JourneyStore.*;
import static com.produs.journey.JourneyData.*;

@Service @RequiredArgsConstructor @Slf4j
class JourneyTasks {
    private final JourneyStore store;
    private final JourneyRuntime runtime;
    private final JourneyWork work;
    private final TransactionTemplate tx;
    private final JdbcTemplate db;
    static final List<String> ACTIONS=List.of("request-evidence","prepare-test","review-results","prepare-plan","verify","hold");

    record Attempt(String code,ObjectNode input,ObjectNode previous){}
    static boolean optedOut(Journal j){
        var preference=j.last("preference");
        return preference!=null&&preference.data().path("optedOut").asBoolean();
    }
    ObjectNode input(User u,Journal j,String code,List<String> refs){
        var goal=j.latest("goal").data();
        boolean plan=code.equals("journey-plan");
        if(plan)check(!refs.isEmpty());
        var findings=plan || code.equals("journey-next") ? work.findings(u,j) : null;
        var facts=new ArrayList<ObjectNode>();
        boolean canPlan=false;
        for(var ref:refs){
            check(ref.matches("e[1-9][0-9]{0,7}"));int version=Integer.parseInt(ref.substring(1));check(version<=j.version());
            var e=j.entries().get(version-1);
            if(plan || (code.equals("journey-next") && e.kind().equals("finding"))){
                check(e.kind().equals("finding"));
                current(e.version()>j.latest("goal").version());
                // A retained note is not permission to reopen a report or assign the work again.
                if(plan) findings.reference(e);
                else {
                    allow(j.product()!=null);
                    if(!findings.adviceOnly(e)){
                        findings.reference(e);
                        canPlan=true;
                    }
                }
                facts.add(obj("ref",ref,"kind","accepted-finding","text",e.data().get("text")));
                continue;
            }
            check(List.of("fact","proof").contains(e.kind()));
            current(e.version()>j.latest("goal").version());
            String kind=e.kind().equals("fact")?e.data().path("kind").asText():"owner-reported";
            var fact=e.data().deepCopy();fact.remove(List.of("reviewer","code"));
            facts.add(obj("ref",ref,"kind",kind,"text",fact.toString()));
        }
        var effects=j.entries().reversed().stream().filter(e->e.version()>j.latest("goal").version() &&
                List.of("apply","guide","decision","proof").contains(e.kind()))
                .limit(6).map(e->e.kind()+" recorded: "+e.version()).toList();
        var available=new ArrayList<>(List.of("request-evidence","hold"));
        if(plan)available.add("prepare-plan");
        else if(code.equals("journey-next")){
            if(canPlan) available.add("prepare-plan");
            if(j.last("apply")!=null)available.add("verify");
        }
        String constraints=goal.path("constraints").asText()+"; "+goal.path("geography").asText()+"; "+goal.path("revision").asText();
        // A future milestone can mention verification before there is any assigned work.
        if(code.equals("journey-next") && canPlan && j.last("apply")==null){
            constraints+=". Current stage: accepted finding, no work assigned in this decision. "
                    +"Verification is not available. Reproducing the issue and measuring a baseline are planning steps. "
                    +"Available actions only: prepare-plan for proposed work, request-evidence for a missing fact, or hold.";
        }
        var value=obj("contract","journey.v1","decisionRef","decision-"+j.version(),"goal",goal.path("goal"),
                "scope",obj("audience",goal.path("audience"),"milestone",goal.path("milestone"),
                "constraints",constraints),
                "available",available,"facts",facts,"lastEffects",effects);
        check(value.toString().length()<=24000);
        return value;
    }
    static ObjectNode validate(String task,ObjectNode output,List<String> refs){
        boolean test=task.equals("journey-experiment"),plan=task.equals("journey-plan");
        boolean assessment=task.equals("journey-assess");
        if(assessment){
            one(output,"topic","demand","alternative","costs");
            one(output,"nextAction","request-evidence","hold");
        }
        exact(output,"nextAction why evidenceRefs unknowns suggestedOutcome"+(assessment?" topic":test?" experiment":plan?" steps":""));
        check(ACTIONS.contains(text(output,"nextAction",60)));
        var cited=strings(output,"evidenceRefs",24,30);
        check(refs.containsAll(cited));
        if(assessment) check(!cited.isEmpty() && new HashSet<>(cited).size()==cited.size());
        strings(output,"unknowns",24,400);text(output,"why",1200);text(output,"suggestedOutcome",1600);
        if(test)ValidationRules.experiment(output.path("experiment"));
        if(plan){
            var steps=output.path("steps");check(steps.isArray()&&steps.size()<=12);
            var seen=new HashSet<String>();
            for(var s:steps){
                exact(s,"ref kind title evidenceRefs dependsOn proof");
                var key=text(s,"ref",40);check(key.matches("[a-zA-Z0-9-]+"));
                one(s,"kind","test","operations","fix");text(s,"title",250);text(s,"proof",500);
                check(s.path("evidenceRefs").size()>0&&refs.containsAll(strings(s,"evidenceRefs",24,30))&&seen.containsAll(strings(s,"dependsOn",12,40))&&seen.add(key));
            }
        }
        return output;
    }
    static boolean technical(Journal j) {
        if (j.product()==null) return false;
        var goal = j.latest("goal");
        var note = j.last("finding");
        return (note!=null && note.version()>goal.version()) ||
                goal.data().path("revision").asText().matches("[0-9a-fA-F]{40}");
    }

    static boolean needsReview(JsonNode response, boolean technical) {
        var output = response.path("output");
        String result = String.join(" ",output.path("why").asText(),output.path("suggestedOutcome").asText(),
                output.path("unknowns").toString(),response.path("question").asText()).toLowerCase(Locale.ROOT);
        return result.contains("journey.v1") || result.contains("evidencerefs") ||
                (technical && (result.contains("buyer demand") || result.contains("willingness to pay")));
    }

    private Attempt reserve(User u,UUID journey,Command c){
        var j=store.lock(u,journey);
        current(!JourneyOutcomes.stopped(j));
        allow(!optedOut(j)&&runtime.ready()&&store.flags.isDrafts());
        var code=one(c.data(),"task","journey-next","journey-plan","journey-assess");
        var refs=strings(c.data(),"refs",24,20);
        var input=input(u,j,code,refs);
        if(code.equals("journey-assess")){
            allow(store.flags.isAssessment());
            input.put("topic",one(c.data(),"topic","demand","alternative"));
            check(!refs.isEmpty() && input.toString().length()<=24000 && refs.size()==new HashSet<>(refs).size());
        } else check(!c.data().has("topic"));
        var previous=db.query("select fingerprint,status,result from journey_attempts where journey_id=? and trigger_id=?",(r,i)->{
            current(hash(c).equals(r.getString(1))&&j.version()<=c.version()+1&&!j.changedSince(c.version(),"preference"));
            if(r.getString(3)==null)return obj("status",r.getString(2));
            var prior=read(r.getString(3));
            current(Objects.equals(store.flags.getRelease(),prior.path("release").asText())&&
                    Objects.equals(store.flags.getTaskHash(),prior.path("taskHash").textValue()));
            return prior;
        },j.id(),c.command());
        if(!previous.isEmpty())return new Attempt(code,null,previous.getFirst());
        current(store.replay(j,c)==null);
        if(code.equals("journey-next") && technical(j)) check(!refs.isEmpty());
        check(c.data().path("confirm").isBoolean()&&c.data().path("confirm").asBoolean());
        reserveAllowance(j,c.command(),hash(c));
        return new Attempt(code,input,null);
    }
    void reserveAllowance(Journal j,UUID command,String fingerprint){
        db.queryForObject("select id from users where id=? for update",UUID.class,j.owner());
        long day=LocalDate.now(ZoneOffset.UTC).atStartOfDay(ZoneOffset.UTC).toInstant().toEpochMilli();
        int count=db.queryForObject("""
                select count(*) from journey_attempts a join owner_journeys j on a.journey_id=j.id
                where j.owner_id=? and a.created_ms>=?
                """,Integer.class,j.owner(),day);
        allow(count<store.flags.getMaxDailyStarts());
        current(db.queryForObject("select count(*) from journey_attempts where journey_id=? and status='pending' and created_ms>?",
                Integer.class,j.id(),now()-180000)==0);
        db.update("insert into journey_attempts(journey_id,trigger_id,fingerprint,status,created_ms) values(?,?,?,'pending',?)",
                j.id(),command,fingerprint,now());
    }
    ObjectNode execute(User u,UUID journey,Command c){
        c.validate();check("assistance".equals(c.kind()));
        var attempt=tx.execute(s->reserve(u,journey,c));
        if(attempt.previous()!=null)return attempt.previous();
        ObjectNode reply;
        String stage="runtime";
        int citations=0;
        try {
            reply=runtime.execute(attempt.code(),attempt.input(),c.command());
            boolean technical = attempt.input().path("facts").findValuesAsText("kind").contains("accepted-finding");
            if("draft".equals(reply.path("status").asText())){
                stage="citations";
                var selected=strings(c.data(),"refs",24,20);
                var output=(ObjectNode)reply.get("output");
                citations=output.path("evidenceRefs").size();
                if(technical) check(citations>0);
                check(selected.containsAll(strings(output,"evidenceRefs",24,30)));
                stage="available-action";
                check(strings(attempt.input(),"available",6,40).contains(output.path("nextAction").asText()));
                stage="topic";
                if(attempt.code().equals("journey-assess"))
                    check(attempt.input().path("topic").equals(output.path("topic")));
                stage="output-contract";
                validate(attempt.code(),output,selected);
            }
        }catch(RuntimeException failed){
            log.warn("Unconfirmed journey task={} command={} stage={} selected={} citations={}",
                    attempt.code(),c.command(),stage,c.data().path("refs").size(),citations);
            reply=obj("status","unconfirmed");
        }
        if(attempt.code().equals("journey-assess"))reply.set("topic",attempt.input().path("topic"));
        var answer=reply;
        return tx.execute(status->{
            var j=store.lock(u,journey);
            boolean valid=j.version()==c.version()&&runtime.ready()&&!optedOut(j);
            if(attempt.code().equals("journey-assess"))valid &= store.flags.isAssessment();
            if(valid&&(attempt.code().equals("journey-plan")||attempt.code().equals("journey-next"))){
                try {input(u,j,attempt.code(),strings(c.data(),"refs",24,20));}
                catch(RuntimeException revoked){valid=false;}
            }
            if(!valid){
                answer.removeAll();answer.put("status","stale");
                if(attempt.input().has("topic"))answer.set("topic",attempt.input().path("topic"));
            }
            answer.put("task",attempt.code()).put("release",store.flags.getRelease()).put("taskHash",store.flags.getTaskHash());
            answer.set("refs",c.data().path("refs"));
            if(j.version()==c.version())store.append(j,c,answer);
            db.update("update journey_attempts set status=?,result=? where journey_id=? and trigger_id=? and status='pending'",
                    answer.path("status").asText(),answer.toString(),journey,c.command());
            return answer;
        });
    }
    List<ObjectNode> activity(Journal j){
        return db.query("select status,created_ms,trigger_id from journey_attempts where journey_id=? order by created_ms desc limit 10",
                (r,i)->obj("status",r.getString(1).equals("pending")&&r.getLong(2)<now()-180000?"unconfirmed":r.getString(1),
                        "time",r.getLong(2),"command",r.getObject(3,UUID.class)),j.id());
    }
}
