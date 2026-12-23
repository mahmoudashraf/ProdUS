package com.produs.journey;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.time.LocalDate;
import java.util.*;
import static com.produs.journey.JourneyData.*;
import static com.produs.journey.JourneyStore.*;

final class ValidationRules {
    static ObjectNode goal(ObjectNode d) {
        return obj("goal",text(d,"goal",400),"audience",text(d,"audience",200),
                "milestone",text(d,"milestone",100),"constraints",text(d,"constraints",400),
                "revision",text(d,"revision",120),"geography",text(d,"geography",120));
    }
    static ObjectNode fact(ObjectNode d){
        var date=day(d,"date");check(!date.isAfter(LocalDate.now()));
        return obj("date",date.toString(),"source",text(d,"source",400),"text",text(d,"text",1000),
                "kind",one(d,"kind","observed","owner-reported","vendor-stated","unknown"),
                "direction",one(d,"direction","supports","contradicts","unknown"),
                "limits",text(d,"limits",500),"topic",one(d,"topic","alternative","demand","operations","delivery","recovery","incident","retention"));
    }
    static ObjectNode experiment(JsonNode d) {
        exact(d,"buyer offer channel metric denominator threshold days effort fallback guide");
        int n=num(d,"denominator",1,1000000);
        var guide=strings(d,"guide",12,300);check(!guide.isEmpty());
        return obj("buyer",text(d,"buyer",200),"offer",text(d,"offer",400),"channel",text(d,"channel",120),
                "metric",text(d,"metric",120),"threshold",num(d,"threshold",1,n),"denominator",n,
                "days",num(d,"days",1,365),"effort",text(d,"effort",150),"fallback",text(d,"fallback",400),"guide",guide);
    }
    static ObjectNode result(Journal j,ObjectNode d){
        var test=j.latest("start");
        current(test.version()==num(d,"baseline",1,j.version())&&!j.changedSince(test.version(),"goal"));
        var spec=test.data().path("spec");
        int target=spec.path("denominator").intValue();
        int reached=num(d,"reached",0,target), paid=num(d,"converted",0,reached);
        var date=day(d,"date");
        check(!date.isBefore(day(test.data(),"start"))&&!date.isAfter(LocalDate.now()));
        var status=date.isAfter(day(test.data(),"end"))?"outside-window":reached<target?"incomplete":
                paid>=spec.path("threshold").intValue()?"limited-trial":"revisit-offer";
        var result=obj("baseline",test.version(),"reached",reached,"converted",paid,"target",target,"status",status,
                "date",date.toString(),"notes",text(d,"notes",800));
        if(d.hasNonNull("attempted"))result.put("attempted",num(d,"attempted",reached,1000000));
        if(d.hasNonNull("refused"))result.put("refused",num(d,"refused",0,reached-paid));
        if(d.hasNonNull("assisted"))result.put("assisted",num(d,"assisted",0,reached));
        return result;
    }
    static ObjectNode followUp(Journal j,ObjectNode d){
        return ReleaseReview.record(j,d);
    }
    static ObjectNode costs(ObjectNode d){
        return JourneyCosts.costs(d);
    }
    static ObjectNode proof(Journal j,ObjectNode d){
        var baseline=j.at(num(d,"work",1,j.version()),"apply");
        String ref=text(d,"step",40);
        var steps=baseline.data().path("receipts");
        check(steps.has(ref));
        var target=text(d,"target",120);
        var evidence=j.at(num(d,"fact",1,j.version()),"fact");
        check(evidence.version()>baseline.version());
        String topic=evidence.data().path("topic").asText();
        boolean comparable=false;
        for(var step:baseline.data().path("steps"))if(step.path("ref").asText().equals(ref)){
            comparable=switch(step.path("kind").asText()){
                case "test" -> Set.of("demand","retention").contains(topic);
                case "operations" -> Set.of("operations","recovery").contains(topic);
                case "fix" -> Set.of("delivery","recovery").contains(topic);
                default -> false;
            };
        }
        var assigned=java.time.Instant.ofEpochMilli(baseline.time()).atZone(java.time.ZoneOffset.UTC).toLocalDate();
        boolean same=comparable&&!day(evidence.data(),"date").isBefore(assigned)
                &&baseline.data().path("revision").asText().equals(target)&&!j.changedSince(baseline.version(),"goal");
        var status=one(d,"status","fixed","still-open","new","reopened","unverified");
        if("fixed".equals(status)){
            check(same&&d.path("accept").isBoolean()&&d.path("accept").asBoolean()
                    &&"observed".equals(evidence.data().path("kind").asText())
                    &&"supports".equals(evidence.data().path("direction").asText()));
        }
        return obj("work",baseline.version(),"step",ref,"fact",evidence.version(),"target",target,"status",same?status:"unverified",
                "reviewer",j.owner(),"coverage",text(d,"coverage",600),"comparable",same);
    }
    static Entry latestRecovery(Journal j){
        int scope=j.latest("goal").version();
        // Older observations may be entered later. Break ties on the same day by save order.
        return j.entries().stream().filter(e->e.version()>scope&&e.kind().equals("fact")
                        &&"recovery".equals(e.data().path("topic").asText()))
                .max(Comparator.comparing((Entry e)->day(e.data(),"date")).thenComparingInt(Entry::version))
                .orElse(null);
    }
    static boolean recovered(Entry latest){
        return latest!=null&&"observed".equals(latest.data().path("kind").asText())
                &&"supports".equals(latest.data().path("direction").asText());
    }
    static ObjectNode decision(Journal j,ObjectNode d){
        var scope=j.latest("goal");
        var previous=j.last("decision");
        var outcome=one(d,"outcome","hold","limited-pilot","proceed","narrow","stop","withdraw");
        boolean release=Set.of("limited-pilot","proceed").contains(outcome);
        boolean close=Set.of("stop","withdraw").contains(outcome);
        // The locked journal owns identity and scope. Never retarget a submitted decision.
        if(d.has("scope"))current(num(d,"scope",1,j.version())==scope.version());
        if(d.has("target"))current(scope.data().path("revision").equals(d.get("target")));
        if(d.has("audience"))current(scope.data().path("audience").equals(d.get("audience")));
        current(!JourneyOutcomes.stopped(j));
        boolean confirmed=d.path("confirm").isBoolean()&&d.path("confirm").asBoolean();
        if(release||close||d.has("scope")||d.has("confirm"))check(confirmed);
        var gaps=outstanding(j);
        var result=obj("outcome",outcome,"scope",scope.version(),"target",scope.data().path("revision"),
                "audience",scope.data().path("audience"),"reason",text(d,"reason",700),"owner",j.owner(),
                "confirm",confirmed,"reminder",false,"recovery",0,"outstanding",gaps);
        if(outcome.equals("withdraw")){
            current(previous!=null&&previous.version()>scope.version()
                    &&Set.of("limited-pilot","proceed").contains(previous.data().path("outcome").asText())
                    &&previous.version()==num(d,"decision",1,j.version()));
            result.put("decision",previous.version());
        }
        if(close)return result;
        var date=day(d,"next");check(!date.isBefore(LocalDate.now()));
        result.put("next",date.toString()).put("reminder",d.path("reminder").isBoolean()&&d.path("reminder").asBoolean())
                .put("monitoring","manual");
        if(release){
            if(outcome.equals("proceed"))check(gaps.isEmpty());
            var latest=latestRecovery(j);
            check(recovered(latest)&&latest.version()==num(d,"recovery",1,j.version()));
            result.put("recovery",latest.version());
            if(d.hasNonNull("volume"))result.put("volume",num(d,"volume",1,10000000));
            if(d.hasNonNull("costLimit"))result.put("costLimit",num(d,"costLimit",0,Integer.MAX_VALUE))
                    .put("currency",one(d,"currency","USD","EUR","GBP"));
            if(d.hasNonNull("rollback"))result.put("rollback",text(d,"rollback",500));
            if(d.hasNonNull("backup"))result.put("backup",text(d,"backup",160));
        }
        for(String kind:List.of("result","trial","costs","followup")){
            var e=j.last(kind);
            if(e!=null&&e.version()>scope.version()&&!(kind.equals("result")&&j.changedSince(e.version(),"start")))
                result.put(kind,e.version());
        }
        if(release||outcome.equals("narrow")||d.hasNonNull("limits"))result.put("limits",text(d,"limits",500));
        if(release||d.hasNonNull("responder"))result.put("responder",text(d,"responder",160));
        if(release||d.hasNonNull("exceptions"))result.put("exceptions",text(d,"exceptions",600));
        return result;
    }
    static List<String> outstanding(Journal j){
        Set<String> open=new LinkedHashSet<>();
        var goal=j.last("goal");
        for(var e:j.entries()){
            if(goal!=null&&e.version()<=goal.version())continue;
            if(e.kind().equals("apply")) e.data().path("receipts").fieldNames().forEachRemaining(k->open.add(e.version()+":"+k));
            if(e.kind().equals("proof")){
                if(goal!=null&&e.data().path("work").asInt()<=goal.version())continue;
                String key=e.data().path("work").asText()+":"+e.data().path("step").asText();
                if("fixed".equals(e.data().path("status").asText()))open.remove(key);else open.add(key);
            }
        }
        return List.copyOf(open);
    }
    static String next(Journal j) {
        var decision=j.last("decision");
        int since=Math.max(j.latest("goal").version(),decision==null?0:decision.version());
        var fact=j.last("fact");
        var follow=j.last("followup");
        // An unrelated observation or task receipt does not resolve the pilot's open concerns.
        if(follow!=null&&follow.version()>since&&(!follow.data().path("signals").isEmpty()
                ||!j.changedSince(follow.version(),"fact","costs","proof","trial"))){
            return switch(follow.data().path("next").asText()){
                case "incident" -> "Check the customer impact before expanding.";
                case "workflow" -> "Repeat the failed customer task before expanding.";
                case "capacity" -> "Review the support load before adding customers.";
                case "cost" -> "Review actual costs against the budget and revenue before expanding.";
                case "retention" -> "Ask why customers did not return.";
                case "scope" -> "Review the customer limit before accepting more customers.";
                case "review" -> "Review the pilot limits before expanding.";
                default -> "Add missing pilot evidence. Unmeasured results are not zero.";
            };
        }
        if(j.entries().stream().anyMatch(e->e.version()>since&&e.kind().equals("fact")&&e.data().path("topic").asText().equals("incident")))
            return "Check the customer impact before expanding.";
        var recovery=latestRecovery(j);
        if(recovery!=null&&recovery.version()>since&&!recovered(recovery))
            return "Check recovery again before starting or expanding the pilot.";
        if(fact!=null&&fact.version()>since){
            var topic=fact.data().path("topic").asText();
            if(topic.equals("retention"))return "Compare repeat use and ask why customers left.";
        }
        var costs=j.last("costs");
        if(costs!=null&&costs.version()>since){
            var base=costs.data().path("base");
            if(base.isMissingNode())return "Fill in missing costs and hours before expanding.";
            if(base.path("overBudget").asLong()>0)return "Reduce spending to fit the cash limit before expanding.";
            if(base.path("over").asLong()>0||base.path("afterTime").asLong()<0)return "Reduce the pilot or the support load before expanding.";
            var stress=costs.data().path("stress");
            if(stress.isMissingNode())return "Estimate the time and cost of a busy month before expanding.";
            if(stress.path("over").asLong()>0||stress.path("afterTime").asLong()<0||stress.path("overBudget").asLong()>0)
                return "Plan for a busy month before expanding. Check your support hours and budget.";
        }
        if(!outstanding(j).isEmpty())return "Compare proof with the agreed work.";
        if(decision!=null&&decision.version()==since&&!j.changedSince(since,"goal","fact","result","proof","costs","apply","start","followup","finding","trial"))
            return switch(decision.data().path("outcome").asText()){
                case "stop" -> "Stopped. Set a new goal to start again.";
                case "withdraw" -> "Decision withdrawn. Set a new goal to start again.";
                default -> "Review your decision on "+decision.data().path("next").asText()+".";
            };
        if(decision!=null&&decision.version()==since)
            return "The evidence has changed. Revisit your decision before expanding.";
        var start=j.last("start");var result=j.last("result");
        if(start==null||j.changedSince(start.version(),"goal"))return "Review your assumptions about customers and what they use today.";
        if(result==null||result.version()<start.version())return "Record what happened by "+start.data().path("end").asText()+".";
        return switch(result.data().path("status").asText()){
            case "incomplete" -> "The test is incomplete. Reach the remaining buyers.";
            case "limited-trial" -> "Try a small pilot. Check delivery time and repeat use.";
            default -> "Revisit the buyer, price or urgency before expanding.";
        };
    }
}
