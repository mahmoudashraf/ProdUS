package com.produs.journey;

import com.fasterxml.jackson.databind.node.ObjectNode;
import java.time.LocalDate;
import java.util.*;
import org.junit.jupiter.api.Test;
import org.springframework.web.server.ResponseStatusException;
import static com.produs.journey.JourneyData.*;
import static com.produs.journey.JourneyStore.*;
import static org.assertj.core.api.Assertions.*;

class ReleaseDecisionTest {
    private final UUID owner=UUID.randomUUID();
    private final String today=LocalDate.now().toString();
    private final List<Entry> entries=new ArrayList<>();

    ReleaseDecisionTest(){
        add("goal",obj("revision","v1","audience","Studios"));
        add("fact",obj("topic","recovery","date",today,"direction","supports","kind","observed"));
    }
    private void add(String kind,ObjectNode data){
        entries.add(new Entry(entries.size()+1,UUID.randomUUID(),kind,data,now()));
    }
    private Journal journal(){
        return new Journal(null,owner,null,entries.size(),List.copyOf(entries));
    }
    private ObjectNode choice(){
        return obj("outcome","limited-pilot","reason","Try one handoff","next",today,"confirm",true,
                "exceptions","One recovery sample","limits","Sample data","responder","Owner","recovery",2);
    }
    private ObjectNode log(){
        return obj("decision",3,"date",today,"source","Owner log","notes","Partial");
    }
    private ObjectNode record(ObjectNode data){
        return ValidationRules.followUp(journal(),data);
    }

    @Test void changedCodeReopensOnlyTheLatestPositiveChecksInThisScope(){
        String pin="a".repeat(40);
        var scope=obj("code","now","revisions",List.of(pin));
        add("apply",obj("receipts",obj("fix",obj(),"check",obj())));
        add("proof",obj("work",3,"step","fix","status","fixed","target",pin));
        add("proof",obj("work",3,"step","check","status","fixed","code","before","target","v1"));
        assertThat(ReleaseScope.staleChecks(journal(),scope)).containsExactly("3:check");
        scope.putArray("revisions").add("b".repeat(40));
        assertThat(ReleaseScope.staleChecks(journal(),scope)).containsExactly("3:fix","3:check");
        add("proof",obj("work",3,"step","fix","status","reopened"));
        assertThat(ReleaseScope.staleChecks(journal(),scope)).containsExactly("3:check");
        assertThat(ValidationRules.outstanding(journal())).containsExactly("3:fix");
        add("goal",obj("revision","v2"));
        assertThat(ReleaseScope.staleChecks(journal(),scope)).isEmpty();
    }

    @Test void decisionUsesTheLockedOwnerAndCurrentScopeAndProceedRequiresProof(){
        add("trial",obj("revision","v1","attempts",2,"failed",1));
        add("apply",obj("receipts",obj("a",obj())));
        var j=journal();
        for(var invalid:List.of(choice().put("confirm","true"),choice().put("confirm",false),
                choice().put("outcome","proceed"),choice().put("recovery",1),choice().put("volume",0),
                choice().put("target","v0"),choice().put("scope",2),choice().put("audience","Everyone")))
            assertThatThrownBy(()->ValidationRules.decision(j,invalid)).isInstanceOf(ResponseStatusException.class);
        var result=ValidationRules.decision(j,choice().put("owner","untrusted").put("scope",1)
                .put("backup","Dev").put("rollback","Pause uploads").put("volume",5));
        assertThat(result.path("owner").asText()).isEqualTo(owner.toString());
        assertThat(result.path("target").asText()).isEqualTo("v1");
        assertThat(result.has("trial")).isFalse();
        assertThat(result.at("/outstanding/0").asText()).isEqualTo("4:a");
        assertThat(result.path("rollback").asText()).isEqualTo("Pause uploads");
        assertThat(result.path("monitoring").asText()).isEqualTo("manual");
        add("proof",obj("work",4,"step","a","status","fixed"));
        assertThat(ValidationRules.decision(journal(),choice().put("outcome","proceed"))
                .path("confirm").asBoolean()).isTrue();
    }

    @Test void withdrawalReferencesTheCurrentCommitmentAndCannotReopenIt(){
        var withdraw=obj("outcome","withdraw","decision",3,"reason","No cover","confirm",true);
        assertThatThrownBy(()->ValidationRules.decision(journal(),withdraw)).isInstanceOf(ResponseStatusException.class);
        add("decision",ValidationRules.decision(journal(),choice()));
        add("followup",record(log().put("incidents",1)));
        var j=journal();
        for(var invalid:List.of(withdraw.deepCopy().put("decision",2),withdraw.deepCopy().put("confirm",false)))
            assertThatThrownBy(()->ValidationRules.decision(j,invalid)).isInstanceOf(ResponseStatusException.class);
        var closed=ValidationRules.decision(j,withdraw);
        assertThat(closed.path("decision").asInt()).isEqualTo(3);
        assertThat(closed.has("next")).isFalse();
        add("decision",closed);
        assertThatThrownBy(()->record(log().put("decision",5))).isInstanceOf(ResponseStatusException.class);
        assertThatThrownBy(()->ValidationRules.decision(journal(),choice())).isInstanceOf(ResponseStatusException.class);
    }

    @Test void stopDoesNotNeedLaunchDetailsAndNewScopeNeedsFreshEvidence(){
        var stop=obj("outcome","stop","reason","No demand","reminder",true);
        assertThatThrownBy(()->ValidationRules.decision(journal(),stop)).isInstanceOf(ResponseStatusException.class);
        var closed=ValidationRules.decision(journal(),stop.put("confirm",true));
        assertThat(closed.path("reminder").asBoolean()).isFalse();
        add("decision",closed);
        assertThatThrownBy(()->record(log())).isInstanceOf(ResponseStatusException.class);
        add("goal",obj("revision","v2","audience","Teams"));
        assertThatThrownBy(()->record(log())).isInstanceOf(ResponseStatusException.class);
        assertThatThrownBy(()->ValidationRules.decision(journal(),choice())).isInstanceOf(ResponseStatusException.class);
        add("fact",entries.get(1).data());
        assertThatThrownBy(()->ValidationRules.decision(journal(),choice().put("scope",1).put("recovery",5)))
                .isInstanceOf(ResponseStatusException.class);
        assertThat(ValidationRules.decision(journal(),choice().put("scope",4).put("recovery",5))
                .path("target").asText()).isEqualTo("v2");
    }

    @Test void actualsStaySeparateFromOneAnotherAndAllCausesSurviveUntilReview(){
        add("decision",ValidationRules.decision(journal(),choice().put("costLimit",10000).put("currency","GBP").put("volume",3)));
        var money=record(log().put("currency","GBP").put("cost",10001).put("revenue",12000));
        assertThat(money.path("next").asText()).isEqualTo("cost");
        assertThat(money.path("cash").intValue()).isEqualTo(1999);
        assertThat(money.path("overBudget").intValue()).isEqualTo(1);
        add("followup",money);
        assertThat(ValidationRules.next(journal())).contains("costs");
        var issues=record(log().put("incidents",1).put("attempts",4).put("failed",1).put("capacity",0)
                .put("minutes",5).put("churned",1).put("customers",4));
        assertThat(issues.path("signals")).isEqualTo(JSON.valueToTree(List.of(
                "incident","workflow","capacity","cost","retention","scope")));
        assertThat(issues.path("next").asText()).isEqualTo("incident");
        assertThat(issues.has("cost")).isFalse();
        add("followup",issues);
        assertThat(record(log()).path("signals")).isEqualTo(issues.path("signals"));
        add("decision",ValidationRules.decision(journal(),choice().put("outcome","hold")));
        assertThatThrownBy(()->record(log())).isInstanceOf(ResponseStatusException.class);
        assertThat(record(log().put("decision",6)).path("signals")).isEmpty();
    }

    @Test void unknownsAreNotZeroAndOnlyMeasuredComparisonsCanTriggerReview(){
        add("decision",ValidationRules.decision(journal(),choice()));
        var partial=record(log().put("eligible",0).put("repeated",0).put("cost",1).put("currency","USD"));
        assertThat(partial.has("cash")).isFalse();
        assertThat(partial.path("next").asText()).isEqualTo("review");
        assertThat(partial.path("missing").toString()).contains("repeat opportunity","revenue","incidents");
        var full=log().put("eligible",1).put("repeated",1).put("incidents",0).put("churned",0)
                .put("minutes",2).put("capacity",2).put("customers",1).put("attempts",1).put("failed",0)
                .put("cost",0).put("revenue",0).put("currency","USD");
        assertThat(record(full).path("next").asText()).isEqualTo("review");
        assertThat(record(full.put("cost",1)).path("next").asText()).isEqualTo("cost");
        assertThat(record(full.put("failed",1)).path("next").asText()).isEqualTo("workflow");
    }

    @Test void holdNeedsNoLaunchDetailsAndOldSamplesRetainSecondaryWarnings(){
        var hold=obj("outcome","hold","scope",1,"reason","Wait for feedback","next",today,"confirm",true);
        var saved=ValidationRules.decision(journal(),hold);
        assertThat(saved.has("responder")).isFalse();
        add("decision",saved);
        add("followup",log().put("eligible",3).put("repeated",2).put("incidents",1).put("next","incident"));
        var partial=record(log().put("minutes",10).put("capacity",5));
        assertThat(partial.path("signals")).isEqualTo(JSON.valueToTree(List.of("incident","capacity","retention")));
        assertThat(partial.has("incidents")).isFalse();
    }

    @Test void impossibleCountsDatesAndUnmatchedMoneyAreRejected(){
        add("decision",ValidationRules.decision(journal(),choice().put("costLimit",0).put("currency","USD")));
        for(var invalid:List.of(log().put("cost",10),log().put("currency","EUR").put("cost",10),
                log().put("currency","USD").put("revenue",-1),log().put("failed",2).put("attempts",1),
                log().put("eligible",1).put("repeated",2),log().put("date",LocalDate.now().plusDays(1).toString()),
                log().put("date",LocalDate.now().minusDays(1).toString()),log().put("target","v2")))
            assertThatThrownBy(()->record(invalid)).isInstanceOf(ResponseStatusException.class);
    }
}
