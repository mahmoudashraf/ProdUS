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
        var decision=j.latest("decision");
        current(decision.version()==num(d,"decision",1,j.version())&&!j.changedSince(decision.version(),"goal"));
        var date=day(d,"date");
        check(!date.isAfter(LocalDate.now())&&!date.isBefore(java.time.Instant.ofEpochMilli(decision.time())
                .atZone(java.time.ZoneId.systemDefault()).toLocalDate()));
        var input=obj("decision",decision.version(),"date",date.toString(),"source",text(d,"source",200),
                "notes",text(d,"notes",800),"target",decision.data().get("target"));
        for(var k:List.of("eligible","repeated","minutes","capacity","incidents"))
            if(d.hasNonNull(k))input.put(k,num(d,k,0,10000000));
        check(!input.has("repeated")||input.has("eligible")&&input.get("repeated").asInt()<=input.get("eligible").asInt());
        String next="evidence";
        if(input.path("incidents").asInt()>0)next="incident";
        else if(input.has("capacity")&&input.path("minutes").asInt()>input.get("capacity").asInt())next="capacity";
        else if(input.has("repeated")&&input.path("eligible").asInt()>input.get("repeated").asInt())next="retention";
        else if(input.has("incidents")&&input.has("minutes")&&input.has("capacity")&&input.has("repeated")&&input.path("eligible").asInt()>0)
            next="review";
        return input.put("next",next);
    }
    static ObjectNode costs(ObjectNode d){
        var result=obj("formula","monthly-v1","currency",one(d,"currency","USD","EUR","GBP"),
                "basis",one(d,"basis","forecast","actual"),"period",text(d,"period",60),
                "sources",text(d,"sources",800),"exclusions",text(d,"exclusions",400));
        List<String> missing=new ArrayList<>();
        for(var key:List.of("customers","price","fixed","variable","shared","minutes","capacity","hourly","stressVariable","stressMinutes")){
            if(!d.hasNonNull(key)){missing.add(key);continue;}
            result.put(key,num(d,key,0,10000000));
        }
        result.set("missing",JSON.valueToTree(missing));
        if(missing.stream().allMatch(k->k.startsWith("stress")))result.set("base",calculate(result,"variable","minutes"));
        if(missing.isEmpty())result.set("stress",calculate(result,"stressVariable","stressMinutes"));
        return result;
    }
    private static ObjectNode calculate(JsonNode input,String cost,String time){
        long n=input.get("customers").longValue(),fixed=input.get("fixed").longValue();
        long cash=n*(input.get("price").longValue()-input.get(cost).longValue())-fixed;
        long minutes=input.get("shared").longValue()+n*input.get(time).longValue();
        var labour=java.math.BigDecimal.valueOf(minutes).multiply(input.get("hourly").decimalValue())
                .divide(java.math.BigDecimal.valueOf(60),0,java.math.RoundingMode.HALF_UP);
        return obj("cash",cash,"minutes",minutes,"afterTime",java.math.BigDecimal.valueOf(cash).subtract(labour),
                "perCustomer",n==0?null:Math.round((double)cash/n),"over",Math.max(0,minutes-input.get("capacity").longValue()));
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
        boolean same=comparable&&baseline.data().path("revision").asText().equals(target)&&!j.changedSince(baseline.version(),"goal");
        var status=one(d,"status","fixed","still-open","new","reopened","unverified");
        if("fixed".equals(status)){
            check(same&&d.path("accept").isBoolean()&&d.path("accept").asBoolean()
                    &&Set.of("observed","owner-reported").contains(evidence.data().path("kind").asText())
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
        var outcome=one(d,"outcome","hold","limited-pilot","proceed","narrow","stop");
        var date=day(d,"next");check(!date.isBefore(LocalDate.now()));
        var gaps=outstanding(j);
        int recovery=0;
        if(Set.of("limited-pilot","proceed").contains(outcome)){
            if(outcome.equals("proceed"))check(gaps.isEmpty());
            check(d.path("confirm").isBoolean()&&d.path("confirm").asBoolean());
            var latest=latestRecovery(j);
            check(recovered(latest)&&latest.version()==num(d,"recovery",1,j.version()));
            recovery=latest.version();
        }
        return obj("outcome",outcome,"scope",scope.version(),"target",scope.data().path("revision"),"reminder",d.path("reminder").isBoolean()&&d.path("reminder").asBoolean(),
                "audience",scope.data().path("audience"),"reason",text(d,"reason",700),"next",date.toString(),
                "limits",text(d,"limits",500),"responder",text(d,"responder",160),"exceptions",text(d,"exceptions",600),
                "recovery",recovery,"outstanding",gaps,"owner",j.owner());
    }
    static List<String> outstanding(Journal j){
        Set<String> open=new LinkedHashSet<>();
        for(var e:j.entries()){
            if(e.kind().equals("apply")) e.data().path("receipts").fieldNames().forEachRemaining(k->open.add(e.version()+":"+k));
            if(e.kind().equals("proof")){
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
        if(follow!=null&&follow.version()>since&&!j.changedSince(follow.version(),"goal","fact","costs","proof")){
            return switch(follow.data().path("next").asText()){
                case "incident" -> "Check the customer impact before expanding.";
                case "capacity" -> "Review the support load before adding customers.";
                case "retention" -> "Ask why customers did not return.";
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
            if(base.path("over").asLong()>0||base.path("afterTime").asLong()<0)return "Reduce the pilot or the support load before expanding.";
            var stress=costs.data().path("stress");
            if(stress.isMissingNode())return "Estimate the time and cost of a busy month before expanding.";
            if(stress.path("over").asLong()>0||stress.path("afterTime").asLong()<0)
                return "Plan for a busy month before expanding. Check your support hours and budget.";
        }
        if(!outstanding(j).isEmpty())return "Compare proof with the agreed work.";
        if(decision!=null&&decision.version()==since&&!j.changedSince(since,"goal","fact","result","proof","costs","apply","start","followup","finding"))
            return "Review your decision on "+decision.data().path("next").asText()+".";
        var start=j.last("start");var result=j.last("result");
        if(start==null||j.changedSince(start.version(),"goal"))return "Choose the most important assumption to test.";
        if(result==null||result.version()<start.version())return "Record what happened by "+start.data().path("end").asText()+".";
        return switch(result.data().path("status").asText()){
            case "incomplete" -> "The test is incomplete. Reach the remaining buyers.";
            case "limited-trial" -> "Try a small pilot. Check delivery time and repeat use.";
            default -> "Revisit the buyer, price or urgency before expanding.";
        };
    }
}
