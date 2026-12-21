package com.produs.journey;

import com.fasterxml.jackson.databind.node.ObjectNode;
import java.time.LocalDate;
import java.util.List;
import static com.produs.journey.JourneyData.*;
import static com.produs.journey.JourneyStore.*;

/** Evidence about the owner's customer task is separate from demand and financial projections. */
final class JourneyOutcomes {
    private JourneyOutcomes() {}

    static ObjectNode trial(Journal j, ObjectNode d) {
        var goal = j.latest("goal");
        current(num(d,"scope",1,j.version()) == goal.version());
        var observed = day(d,"date");
        check(!observed.isAfter(LocalDate.now()));
        int attempts = num(d,"attempts",1,1000000);
        int completed = num(d,"completed",0,attempts);
        int assisted = num(d,"assisted",0,completed);
        var record = obj("task",text(d,"task",250),"date",observed.toString(),
                "scope",goal.version(),"revision",goal.data().get("revision"),
                "source",text(d,"source",300),"notes",text(d,"notes",600),
                "attempts",attempts,"completed",completed,"assisted",assisted,
                "unaided",completed-assisted,"failed",attempts-completed);
        for (var field : List.of("minutes","baselineMinutes","supportMinutes"))
            if (d.hasNonNull(field)) record.put(field,num(d,field,0,10000000));
        if (d.hasNonNull("defer")) record.put("defer",text(d,"defer",400));
        return record;
    }

    static boolean stopped(Journal j) {
        var decision = j.last("decision");
        return decision != null && !j.changedSince(decision.version(),"goal")
                && List.of("stop","withdraw").contains(decision.data().path("outcome").asText());
    }

    static void summarize(Journal j, ObjectNode response) {
        var decision = j.last("decision");
        if (decision == null) return;
        boolean closed = stopped(j);
        boolean changed = j.changedSince(decision.version(),"goal","fact","apply","proof","trial",
                "result","costs","start","followup","finding","product");
        // Only these fields may be offered for export. No free text, contacts or product identifiers.
        response.set("safeSummary",obj("asOf",decision.time(),
                "outcome",changed ? "revisit" : decision.data().path("outcome").asText(),
                "releaseVerified",false));
        if (closed) {
            response.put("closed",true);
            response.put("next","This decision is closed. Your work and evidence are saved.");
            return;
        }
        if (j.changedSince(decision.version(),"goal","followup")) return;
        var reminder = j.last("reminder");
        boolean on = reminder != null && reminder.version()>decision.version()
                ? reminder.data().path("enabled").asBoolean() : decision.data().path("reminder").asBoolean();
        if (on) response.put("reminder",decision.data().path("next").asText());
    }
}
