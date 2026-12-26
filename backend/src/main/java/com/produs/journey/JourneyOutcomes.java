package com.produs.journey;

import com.fasterxml.jackson.databind.node.ObjectNode;
import java.util.List;
import static com.produs.journey.JourneyData.*;
import static com.produs.journey.JourneyStore.*;

/** Preserve existing decisions and history, including records from retired flows. */
final class JourneyOutcomes {
    private JourneyOutcomes() {}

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
