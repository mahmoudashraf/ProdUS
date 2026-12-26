package com.produs.journey;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.produs.entity.User;
import com.produs.review.ReviewObservation;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

import java.util.List;
import java.util.Objects;
import java.util.UUID;

import static com.produs.journey.JourneyData.*;
import static com.produs.journey.JourneyStore.*;

/** An applied task is the immutable baseline. Access to the new checkout is a separate grant. */
@Service
@RequiredArgsConstructor
public class JourneyFixChecks {
    private final JourneyStore store;

    public ObjectNode bind(User owner, UUID product, JsonNode selection, String repository, String target, String topic) {
        exact(selection, "journey work step note");
        var journal = store.lock(owner, id(selection, "journey"));
        allow(product.equals(journal.product()) && store.flags.isDrafts() && store.flags.isExecution()
                && !JourneyTasks.optedOut(journal) && !JourneyOutcomes.stopped(journal));
        var context = forTopic(task(journal, selection, target), topic);
        allow(repository.equals(context.path("repository").textValue()) && topic.equals(context.path("topic").textValue()));
        return context;
    }

    private static ObjectNode forTopic(ObjectNode baseline, String selected) {
        if (ReviewObservation.migratedTopic(baseline.path("topic").asText(), selected))
            baseline.put("topic", selected);
        return baseline;
    }

    static ObjectNode task(Journal j, JsonNode selection, String target) {
        var assignment = j.at(num(selection, "work", 1, j.version()), "apply");
        var taskRef = text(selection, "step", 40);
        var data = assignment.data();
        var label = text(data,"revision",120);
        current(j.latest("goal").version() == data.path("scope").asInt()
                && label.equals(j.latest("goal").data().path("revision").asText()));
        var receipt = data.path("receipts").path(taskRef);
        check(List.of("brief-ready","assigned").contains(receipt.path("state").asText()));
        var note = j.at(num(selection,"note",1,assignment.version()-1),"finding");
        var finding = note.data();
        // A short owner label can identify the already cited commit, never a branch tip.
        var baseline = text(finding,"revision",40);
        // A single-finding assignment carries its own server-resolved baseline.
        // The enclosing goal can still have an owner label rather than a SHA.
        if (data.has("findingRevision")) {
            current(text(data,"findingIdentity",128).equals(text(finding,"identity",128))
                    && baseline.equals(text(data,"findingRevision",40)));
            label=baseline;
        }
        current(note.version()>data.path("scope").asInt() && label.matches("[0-9a-f]{7,40}")
                && baseline.startsWith(label) && baseline.matches("[0-9a-f]{40}")
                && !baseline.equals(target) && target.matches("[0-9a-f]{40}"));
        var citation = finding.path("citations").path(0);
        var topic = text(citation,"topic",32);
        check(ReviewObservation.canVerifyTopic(topic));
        for (var step : data.path("steps")) {
            if (!taskRef.equals(step.path("ref").asText())) continue;
            // A verdict on one issue cannot close a task that bundles other findings.
            check("fix".equals(step.path("kind").asText()) && !step.has("observation"));
            var notes = strings(step,"evidenceRefs",24,20).stream()
                    .filter(ref -> JourneyWork.evidence(j,ref).kind().equals("finding")).toList();
            check(notes.equals(List.of("e"+note.version())));
            return obj("journey",j.id(),"work",assignment.version(),"step",taskRef,"note",note.version(),
                    "baseline",baseline,"target",target,"repository",text(finding,"repository",250),
                    "topic",topic,"path",text(citation,"path",512),"line",num(citation,"line",1,Integer.MAX_VALUE),
                    "text",text(finding,"text",500),"title",text(step,"title",250),"proof",text(step,"proof",500));
        }
        throw bad();
    }

    static ObjectNode accept(Journal j, ObjectNode request, JsonNode report) {
        exact(request, "work step review accept");
        var review = id(request,"review");
        var context = report.path("verification");
        var target = text(context,"target",40);
        check(request.path("accept").isBoolean() && request.path("accept").booleanValue());
        allow(j.id().equals(id(context,"journey")) && Objects.equals(j.product(),id(report,"productId"))
                && review.equals(id(report,"ref")) && context.path("work").equals(request.path("work"))
                && context.path("step").equals(request.path("step"))
                && forTopic(task(j,context,target), context.path("topic").asText()).equals(context));
        // Only the current, complete, attributed result can be accepted. Neither the manager's
        // prose nor an empty list of findings establishes that a change fixed the issue.
        var turns = report.path("sourceUpdates");
        var check = turns.path(1);
        current("completed".equals(report.path("outcome").textValue()) && "completed".equals(report.path("jobState").textValue())
                && !report.path("archived").asBoolean(true) && turns.size()==2
                && "OVERVIEW".equals(turns.path(0).path("topic").textValue())
                && context.path("topic").equals(check.path("topic")) && target.equals(check.path("revision").textValue())
                && target.equals(report.at("/source/revision").textValue())
                && context.path("repository").equals(report.at("/source/repository"))
                && j.entries().stream().noneMatch(e -> e.kind().equals("proof") && review.toString().equals(e.data().path("review").textValue())));
        var proof = check.path("verification");
        var status = switch(one(proof,"outcome","supported","still-open","inconclusive")) {
            case "supported" -> "fixed";
            case "still-open" -> "still-open";
            default -> "unverified";
        };
        return obj("work",context.get("work"),"step",context.get("step"),"note",context.get("note"),
                "review",review,"accept",true,"baseline",context.get("baseline"),"target",target,
                "status",status,"comparable",!"unverified".equals(status),"reviewer",j.owner(),
                "coverage",text(proof,"reason",600),"path",text(proof,"path",512),"line",num(proof,"line",1,Integer.MAX_VALUE));
    }
}
