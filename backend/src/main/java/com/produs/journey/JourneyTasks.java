package com.produs.journey;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.produs.entity.User;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;
import java.time.*;
import java.util.*;
import static com.produs.journey.JourneyStore.*;
import static com.produs.journey.JourneyData.*;

@Service @RequiredArgsConstructor
class JourneyTasks {
    private final JourneyStore store;
    private final JourneyRuntime runtime;
    private final TransactionTemplate tx;
    private final JdbcTemplate db;
    static final List<String> ACTIONS=List.of("request-evidence","prepare-test","review-results","prepare-plan","verify","hold");

    record Attempt(String code,ObjectNode input,ObjectNode previous){}
    static ObjectNode input(Journal j,List<String> refs){
        var goal=j.latest("goal").data();
        var facts=new ArrayList<ObjectNode>();
        for(var ref:refs){
            check(ref.matches("e[1-9][0-9]{0,7}"));int version=Integer.parseInt(ref.substring(1));check(version<=j.version());
            var e=j.entries().get(version-1);
            check(List.of("fact","result","costs","proof").contains(e.kind()));
            String kind=e.kind().equals("fact")?e.data().path("kind").asText():e.kind().equals("costs")?"calculated":"owner-reported";
            var fact=e.data().deepCopy();fact.remove("reviewer");
            if(e.kind().equals("result"))fact.set("test",j.at(e.data().path("baseline").asInt(),"start").data().path("spec"));
            facts.add(obj("ref",ref,"kind",kind,"text",fact.toString()));
        }
        var effects=j.entries().reversed().stream().filter(e->List.of("apply","start","guide","decision","proof").contains(e.kind()))
                .limit(6).map(e->e.kind()+" recorded: "+e.version()).toList();
        var value=obj("contract","journey.v1","decisionRef","decision-"+j.version(),"goal",goal.path("goal"),
                "scope",obj("audience",goal.path("audience"),"milestone",goal.path("milestone"),
                "constraints",goal.path("constraints").asText()+"; "+goal.path("geography").asText()+"; "+goal.path("revision").asText()),
                "available",ACTIONS,"facts",facts,"lastEffects",effects);
        check(value.toString().length()<=24000);
        return value;
    }
    static ObjectNode validate(String task,ObjectNode output,List<String> refs){
        boolean test=task.equals("journey-experiment"),plan=task.equals("journey-plan");
        exact(output,"nextAction why evidenceRefs unknowns suggestedOutcome"+(test?" experiment":plan?" steps":""));
        check(ACTIONS.contains(text(output,"nextAction",60)));
        var cited=strings(output,"evidenceRefs",24,30);
        check(refs.containsAll(cited));
        strings(output,"unknowns",24,400);text(output,"why",1200);text(output,"suggestedOutcome",1600);
        if(test)ValidationRules.experiment(output.path("experiment"));
        if(plan){
            var steps=output.path("steps");check(steps.isArray()&&steps.size()<=12);
            var seen=new HashSet<String>();
            for(var s:steps){
                exact(s,"ref kind title evidenceRefs dependsOn proof");
                var key=text(s,"ref",40);check(key.matches("[a-zA-Z0-9-]+"));
                one(s,"kind","test","operations","fix");text(s,"title",250);text(s,"proof",500);
                check(refs.containsAll(strings(s,"evidenceRefs",24,30))&&seen.containsAll(strings(s,"dependsOn",12,40))&&seen.add(key));
            }
        }
        return output;
    }
    private Attempt reserve(User u,UUID journey,Command c){
        var j=store.lock(u,journey);
        var code=one(c.data(),"task","journey-next","journey-interpret","journey-experiment","journey-plan");
        var previous=db.query("select fingerprint,status,result from journey_attempts where journey_id=? and trigger_id=?",(r,i)->{
            current(hash(c).equals(r.getString(1)));
            return r.getString(3)!=null?read(r.getString(3)):obj("status",r.getString(2));
        },j.id(),c.command());
        if(!previous.isEmpty())return new Attempt(code,null,previous.getFirst());
        current(store.replay(j,c)==null);
        allow(runtime.ready()&&store.flags.isDrafts()&&(!code.equals("journey-interpret")||store.flags.isReassessment()));
        var input=input(j,strings(c.data(),"refs",24,20));
        check(c.data().path("confirm").isBoolean()&&c.data().path("confirm").asBoolean());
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
                j.id(),c.command(),hash(c),now());
        return new Attempt(code,input,null);
    }
    ObjectNode execute(User u,UUID journey,Command c){
        c.validate();check("assistance".equals(c.kind()));
        var attempt=tx.execute(s->reserve(u,journey,c));
        if(attempt.previous()!=null)return attempt.previous();
        ObjectNode reply;
        try {
            reply=runtime.execute(attempt.code(),attempt.input(),c.command());
            if("draft".equals(reply.path("status").asText()))
                validate(attempt.code(),(ObjectNode)reply.get("output"),strings(c.data(),"refs",24,20));
        }catch(RuntimeException failed){reply=obj("status","unconfirmed");}
        var answer=reply;
        return tx.execute(status->{
            var j=store.lock(u,journey);
            if(j.version()!=c.version()||!runtime.ready()){
                answer.removeAll();answer.put("status","stale");
            }
            answer.put("task",attempt.code()).put("release",store.flags.getRelease());
            answer.set("refs",c.data().path("refs"));
            if(j.version()==c.version())store.append(j,c,answer);
            db.update("update journey_attempts set status=?,result=? where journey_id=? and trigger_id=? and status='pending'",
                    answer.path("status").asText(),answer.toString(),journey,c.command());
            return answer;
        });
    }
    List<ObjectNode> activity(Journal j){
        return db.query("select status,created_ms from journey_attempts where journey_id=? order by created_ms desc limit 10",
                (r,i)->obj("status",r.getString(1).equals("pending")&&r.getLong(2)<now()-180000?"unconfirmed":r.getString(1),
                        "time",r.getLong(2)),j.id());
    }
}
