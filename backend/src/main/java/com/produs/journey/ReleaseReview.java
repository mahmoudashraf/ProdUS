package com.produs.journey;

import com.fasterxml.jackson.databind.node.ObjectNode;
import java.time.Instant;
import java.time.LocalDate;
import java.time.YearMonth;
import java.time.ZoneId;
import java.util.*;
import static com.produs.journey.JourneyData.*;
import static com.produs.journey.JourneyStore.*;

final class ReleaseReview {
    private static final List<String> PRIORITY = List.of("incident","workflow","capacity","cost","retention","scope");
    private static final List<String> COUNTS = List.of("incidents","attempts","failed","minutes","capacity",
            "eligible","repeated","churned","customers");

    static ObjectNode record(Journal j,ObjectNode d){
        var decision=j.latest("decision");
        var baseline=decision.data();
        current(decision.version()==num(d,"decision",1,j.version())&&!j.changedSince(decision.version(),"goal")
                &&!JourneyOutcomes.stopped(j));
        if(d.has("target"))current(baseline.path("target").equals(d.get("target")));
        var date=day(d,"date");
        check(!date.isAfter(LocalDate.now())&&!date.isBefore(Instant.ofEpochMilli(decision.time())
                .atZone(ZoneId.systemDefault()).toLocalDate()));
        var sample=obj("decision",decision.version(),"date",date.toString(),"source",text(d,"source",200),
                "notes",text(d,"notes",800),"target",baseline.get("target"),"monitoring","manual");
        for(var key:COUNTS)if(d.hasNonNull(key))sample.put(key,num(d,key,0,10000000));
        check(!sample.has("repeated")||sample.has("eligible")&&sample.get("repeated").asInt()<=sample.get("eligible").asInt());
        check(!sample.has("failed")||!sample.has("attempts")||sample.get("failed").asInt()<=sample.get("attempts").asInt());

        if(d.hasNonNull("cost")||d.hasNonNull("revenue"))compareMoney(d,baseline,sample,date);

        var missing=new ArrayList<String>();
        for(var key:COUNTS)if(!sample.has(key))missing.add(key);
        for(var key:List.of("cost","revenue"))if(!sample.has(key))missing.add(key);
        if(sample.has("eligible")&&sample.get("eligible").asInt()==0)missing.add("repeat opportunity");
        if(sample.has("attempts")&&sample.get("attempts").asInt()==0)missing.add("task observation");
        sample.set("missing",JSON.valueToTree(missing));

        // Keep concerns open until a new owner decision, without combining figures from separate samples.
        var signals=new HashSet<String>();
        collect(signals,sample,baseline);
        for(var prior:j.entries().reversed()){
            if(prior.version()<=decision.version())break;
            if(!prior.kind().equals("followup")||prior.data().path("decision").asInt()!=decision.version())continue;
            if(prior.data().has("signals")){
                prior.data().get("signals").forEach(s->signals.add(s.asText()));
                break;
            }
            collect(signals,prior.data(),baseline);
        }
        var ordered=PRIORITY.stream().filter(signals::contains).toList();
        sample.set("signals",JSON.valueToTree(ordered));
        return sample.put("next",ordered.isEmpty()?(missing.isEmpty()?"review":"evidence"):ordered.getFirst());
    }

    private static void compareMoney(ObjectNode d,ObjectNode baseline,ObjectNode sample,LocalDate date){
        var currency=one(d,"currency","USD","EUR","GBP");
        // A monthly cap only applies to month-to-date totals in the agreed currency.
        if(baseline.has("costLimit"))check(currency.equals(baseline.path("currency").asText()));
        sample.put("currency",currency).put("month",YearMonth.from(date).toString());
        for(var key:List.of("cost","revenue"))if(d.hasNonNull(key))sample.put(key,num(d,key,0,Integer.MAX_VALUE));
        if(sample.has("cost")&&baseline.has("costLimit"))
            sample.put("overBudget",Math.max(0,sample.get("cost").asInt()-baseline.get("costLimit").asInt()));
        if(sample.has("cost")&&sample.has("revenue"))
            sample.put("cash",sample.get("revenue").asInt()-sample.get("cost").asInt());
    }

    private static void collect(Set<String> signals,ObjectNode sample,ObjectNode baseline){
        if(sample.path("incidents").asInt()>0)signals.add("incident");
        if(sample.path("failed").asInt()>0)signals.add("workflow");
        if(sample.has("capacity")&&sample.path("minutes").asInt()>sample.get("capacity").asInt())signals.add("capacity");
        if(sample.path("overBudget").asInt()>0||sample.path("cash").asInt()<0)signals.add("cost");
        if(sample.path("churned").asInt()>0||sample.has("repeated")&&sample.path("eligible").asInt()>sample.get("repeated").asInt())
            signals.add("retention");
        if(baseline.has("volume")&&sample.path("customers").asInt()>baseline.get("volume").asInt())signals.add("scope");
    }
}
