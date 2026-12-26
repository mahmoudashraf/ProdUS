package com.produs.journey;

import com.produs.review.ReviewProperties;
import org.junit.jupiter.api.Test;
import org.springframework.web.server.ResponseStatusException;
import java.util.*;
import static org.assertj.core.api.Assertions.*;
import static com.produs.journey.JourneyData.*;
import static com.produs.journey.JourneyStore.*;

class JourneyRulesTest {
    @Test void costsIncludeFounderTimeAndDoNotInventMissingNumbers(){
        var input=obj("currency","USD","basis","forecast","period","December","sources","Estimate","exclusions","Tax",
            "customers",20,"price",4900,"fixed",10000,"variable",800,"shared",240,"minutes",45,"capacity",720,
            "hourly",3000,"stressMinutes",90,"stressVariable",1400);
        var result=ValidationRules.costs(input);
        assertThat(result.at("/base/cash").asLong()).isEqualTo(72000);
        assertThat(result.at("/base/afterTime").asLong()).isEqualTo(15000);
        assertThat(result.at("/base/minutes").asLong()).isEqualTo(19*60);
        assertThat(result.at("/base/over").asLong()).isEqualTo(7*60);
        assertThat(result.at("/stress/afterTime").asLong()).isEqualTo(-42000);
        assertThat(ValidationRules.costs(input.put("customers",0)).at("/base/perCustomer").isNull()).isTrue();
        input.remove("fixed");
        assertThat(ValidationRules.costs(input).has("base")).isFalse();
    }
    @Test void pastCostForecastsAndPreviousVersionWorkDoNotDriveTheNextAction(){
        var prior=new Entry(1,null,"apply",obj("receipts",obj("old",obj())),0);
        var scope=new Entry(2,null,"goal",obj("revision","new"),0);
        var costs=new Entry(3,null,"costs",obj("base",obj("overBudget",100,"afterTime",300)),0);
        var journal=new Journal(null,null,null,3,List.of(prior,scope,costs));
        assertThat(ValidationRules.outstanding(journal)).isEmpty();
        assertThat(ValidationRules.next(journal)).doesNotContain("cash limit").contains("customers");
    }
    @Test void cannotCloseWorkWithUnrelatedEvidence(){
        var step=obj("ref","a","kind","fix");
        var work=obj("revision","one","receipts",obj("a",obj()),"steps",List.of(step));
        var fact=obj("topic","alternative","direction","supports","kind","observed");
        var j=new Journal(null,null,null,2,List.of(new Entry(1,null,"apply",work,1),new Entry(2,null,"fact",fact,2)));
        var proof=obj("work",1,"step","a","target","one","fact",2,"status","fixed","accept",true,"coverage","Email");
        assertThatThrownBy(()->ValidationRules.proof(j,proof)).isInstanceOf(ResponseStatusException.class);
        assertThat(ValidationRules.proof(j,proof.put("status","still-open")).path("status").asText()).isEqualTo("unverified");
        fact.put("topic","delivery").put("date","2026-12-21").put("kind","owner-reported");
        assertThatThrownBy(()->ValidationRules.proof(j,proof.put("status","fixed"))).isInstanceOf(ResponseStatusException.class);
    }
    @Test void checkingNewerCodeNeedsAnObservedPinOnThatProduct(){
        var work=obj("revision","a".repeat(40),"receipts",obj("fix",obj()),"steps",List.of(obj("ref","fix","kind","fix")));
        var observation=obj("topic","delivery","direction","supports","date","2026-12-21","kind","observed");
        var j=new Journal(null,null,java.util.UUID.randomUUID(),2,List.of(
                new Entry(1,null,"apply",work,1),new Entry(2,null,"fact",observation,2)));
        var proof=obj("work",1,"step","fix","target","b".repeat(40),"fact",2,"status","fixed","accept",true,"coverage","One row");
        assertThatThrownBy(()->ValidationRules.proof(j,proof)).isInstanceOf(ResponseStatusException.class);
        observation.put("code","fingerprint").put("checkedRevision","b".repeat(40));
        assertThat(ValidationRules.proof(j,proof).path("comparable").asBoolean()).isTrue();
        proof.put("target","c".repeat(40));
        assertThatThrownBy(()->ValidationRules.proof(j,proof)).isInstanceOf(ResponseStatusException.class);
    }
    @Test void rejectsForgedRefsCyclesAndExtraEffects(){
        var step=obj("ref","s","kind","fix","title","Verify","proof","Record","dependsOn",List.of("s"),"evidenceRefs",List.of("e1"));
        var output=obj("nextAction","prepare-plan","why","Test","unknowns",List.of(),"suggestedOutcome","Check",
                "steps",List.of(step),"evidenceRefs",List.of("e1"));
        assertThatThrownBy(()->JourneyTasks.validate("journey-plan",output,List.of("e1"))).isInstanceOf(ResponseStatusException.class);
        step.putArray("dependsOn");
        output.set("steps",JSON.valueToTree(List.of(step)));
        assertThatThrownBy(()->JourneyTasks.validate("journey-plan",output,List.of("e2"))).isInstanceOf(ResponseStatusException.class);
        assertThat(JourneyTasks.validate("journey-plan",output,List.of("e1"))).isSameAs(output);
        output.put("invite",true);
        assertThatThrownBy(()->JourneyTasks.validate("journey-plan",output,List.of("e1"))).isInstanceOf(ResponseStatusException.class);
    }
    @Test void rejectsChangedPublicationOrSideEffects(){
        var settings=new JourneySettings();settings.setRelease("one");settings.setTaskHash("first");
        var client=new JourneyRuntime(settings,new ReviewProperties());
        var body=obj("taskCode","journey-next","configurationVersion","one","taskConfigurationHash","first","runId","run",
                "outputSchemaVersion","1","sideEffectsExecuted",false,"sideEffectsStatus","NONE","status","SUCCEEDED","output",obj());
        assertThat(client.parse("journey-next",body).path("status").asText()).isEqualTo("draft");
        for(String key:List.of("taskCode","configurationVersion","taskConfigurationHash","outputSchemaVersion","sideEffectsStatus"))
            assertThatThrownBy(()->client.parse("journey-next",body.deepCopy().put(key,"changed"))).isInstanceOf(ResponseStatusException.class);
        assertThatThrownBy(()->client.parse("journey-next",body.put("sideEffectsExecuted",true))).isInstanceOf(ResponseStatusException.class);
    }
}
