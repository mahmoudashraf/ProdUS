package com.produs.journey;

import com.fasterxml.jackson.databind.node.ObjectNode;
import org.junit.jupiter.api.Test;
import org.springframework.web.server.ResponseStatusException;
import java.util.*;

import static com.produs.journey.JourneyData.*;
import static com.produs.journey.JourneyStore.*;
import static org.assertj.core.api.Assertions.*;

class JourneyFixChecksTest {
    private final String base = "a".repeat(40), target = "b".repeat(40);
    private final UUID review = UUID.randomUUID();
    private final ObjectNode note = obj("revision",base, "repository","org/build", "text","Deploy reports false success",
            "citations",List.of(obj("topic","DEVOPS","path","deploy.sh","line",14)));
    private final ObjectNode step = obj("kind","fix","title","Gate deployment","ref","task1",
            "proof","Both checks must pass","evidenceRefs",List.of("e2"));
    private final ObjectNode apply = obj("scope",1,"revision",base,"steps",List.of(step),
            "receipts",obj("task1",obj("state","assigned")));
    private final Journal journal = new Journal(UUID.randomUUID(), UUID.randomUUID(), UUID.randomUUID(), 3,
            List.of(entry(1,"goal",obj("revision",base)),entry(2,"finding",note),entry(3,"apply",apply)));
    private final ObjectNode request = obj("work",3,"step","task1","review",review,"accept",true);

    private static Entry entry(int version, String kind, ObjectNode data) {
        return new Entry(version,UUID.randomUUID(),kind,data,now());
    }

    private ObjectNode context(String pin) {
        return JourneyFixChecks.task(journal,obj("work",3,"step","task1","note",2),pin);
    }

    private ObjectNode report(String outcome) {
        var turn = obj("topic","DEVOPS","revision",target,"verification",obj("outcome",outcome,
                "reason","Both services checked","path","deploy.sh","line",23));
        return read(obj("jobState","completed","outcome","completed","archived",false,
                "source",obj("revision",target,"repository","org/build"), "verification",context(target),
                "sourceUpdates",List.of(obj("topic","OVERVIEW"),turn),"productId",journal.product(),"ref",review).toString());
    }

    private void reject(ObjectNode report) {
        assertThatThrownBy(() -> JourneyFixChecks.accept(journal,request,report)).isInstanceOf(ResponseStatusException.class);
    }

    @org.junit.jupiter.params.ParameterizedTest
    @org.junit.jupiter.params.provider.ValueSource(strings = {"SQL_QUERIES", "REQUEST_LATENCY", "CODE_SIZE",
            "FRONTEND_WEIGHT", "DELIVERY_PIPELINE",
            "LIVE_FUNCTIONS", "FEATURE_GAPS", "API_CONTRACTS", "CRITICAL_FLOW", "DATA_INTEGRITY",
            "BUSINESS_RULES", "TEST_GAPS", "AI_CODE_CLEANUP", "ERROR_RECOVERY", "OBSERVABILITY",
            "ENV_CONFIG", "INTEGRATIONS", "AI_QUALITY", "PAYMENTS", "RESOURCE_COST"})
    void focusedChecksRequireTheirOwnCitedSkill(String topic) {
        ((ObjectNode)note.at("/citations/0")).put("topic",topic);
        var result = report("supported");
        reject(result);
        ((ObjectNode)result.at("/sourceUpdates/1")).put("topic",topic);
        assertThat(JourneyFixChecks.accept(journal,request,result).path("status").asText()).isEqualTo("fixed");
    }

    @Test void namedGoalKeepsExactApprovedSourceBaseline() {
        journal.latest("goal").data().put("revision","Pilot");
        apply.put("revision","Pilot").put("findingRevision",base).put("findingIdentity","team-query");
        note.put("identity","team-query");
        assertThat(context(target).path("baseline").asText()).isEqualTo(base);
        assertThatThrownBy(()->context(base)).isInstanceOf(ResponseStatusException.class);
        apply.put("findingIdentity","different");
        assertThatThrownBy(()->context(target)).isInstanceOf(ResponseStatusException.class);
        apply.put("findingIdentity","team-query").put("findingRevision",target);
        assertThatThrownBy(()->context(target)).isInstanceOf(ResponseStatusException.class);
    }

    @Test void storesTheCheckedRevisionAndOnlyTheActualVerdict() {
        Map.of("supported","fixed","still-open","still-open","inconclusive","unverified").forEach((answer,status) -> {
            var result = JourneyFixChecks.accept(journal,request,report(answer));
            assertThat(result.path("status").asText()).isEqualTo(status);
            assertThat(result.path("line").asInt()).isEqualTo(23);
            assertThat(result.path("target").asText()).isEqualTo(target);
            assertThat(result.path("baseline").asText()).isEqualTo(base);
            assertThat(result.path("comparable").asBoolean()).isEqualTo(!status.equals("unverified"));
        });
    }

    @Test void cannotBorrowAnotherRevisionOrTaskOrSupplyAVerdict() {
        reject(report("supported").put("ref",UUID.randomUUID().toString()));
        reject(report("supported").put("productId",UUID.randomUUID().toString()));
        var report = report("supported");
        ((ObjectNode)report.at("/sourceUpdates/1")).put("revision",base);
        reject(report);
        report=report("supported");
        ((ObjectNode)report.path("verification")).put("step","task2");
        reject(report);
        request.put("status","fixed");
        reject(report("still-open"));
    }

    @Test void requiresExplicitCurrentCitedEvidence() {
        reject(report("supported").put("archived",true));
        reject(report("supported").put("jobState","waiting"));
        var empty=report("supported");
        empty.putArray("sourceUpdates");
        reject(empty);
        var report=report("supported");
        ((ObjectNode)report.at("/sourceUpdates/1/verification")).remove("line");
        reject(report);
        reject(report("unknown"));
    }

    @Test void shortGoalOnlyMatchesTheFullImmutableCitation() {
        journal.latest("goal").data().put("revision","aaaaaaa");
        apply.put("revision","aaaaaaa");
        assertThat(context(target).path("baseline").asText()).isEqualTo(base);
        assertThatThrownBy(() -> context(base)).isInstanceOf(ResponseStatusException.class);
        note.put("revision","c".repeat(40));
        assertThatThrownBy(() -> context(target)).isInstanceOf(ResponseStatusException.class);
        note.put("revision","aaaaaaa");
        assertThatThrownBy(() -> context(target)).isInstanceOf(ResponseStatusException.class);
    }

    @Test void rejectsAnUnchangedPinOrMultipleFindings() {
        assertThatThrownBy(() -> context(base)).isInstanceOf(ResponseStatusException.class);
        ((ObjectNode)apply.at("/steps/0")).putArray("evidenceRefs").add("e2").add("e2");
        assertThatThrownBy(() -> context(target)).isInstanceOf(ResponseStatusException.class);
    }

    @Test void cannotReuseProofOrReopenAnOlderGoal() {
        for (String kind:List.of("proof","goal")) {
            var history=new ArrayList<>(journal.entries());
            history.add(entry(4,kind,obj("review",review)));
            var newer=new Journal(journal.id(),journal.owner(),journal.product(),4,history);
            assertThatThrownBy(() -> JourneyFixChecks.accept(newer,request,report("supported")))
                    .isInstanceOf(ResponseStatusException.class);
        }
    }
}
