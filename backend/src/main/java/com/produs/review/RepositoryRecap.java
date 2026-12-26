package com.produs.review;

import java.util.*;

import static com.produs.review.ReviewJson.*;

/** The manager retains only two prior observations. Carry the checked results of longer
 * reviews in the terminal wake, never a second event or a change to the owner's transcript. */
final class RepositoryRecap {
    private RepositoryRecap() {}

    static String terminal(Map<String,Object> current, List<CodexReadiness.Turn> previous) {
        var event = new TreeMap<>(current);
        var earlier = new LinkedHashMap<String,List<?>>();
        for (var turn : previous) {
            var record = object(turn.finding());
            if (!turn.phase().equals(record.get("topic")) || !current.get("revision").equals(record.get("revision")))
                throw conflict(); // Never mix topics or revisions into a signed receipt.
            earlier.put(turn.phase(), (List<?>)record.get("findings"));
        }
        var rows = new ArrayList<Map<String,Object>>();
        var engineering = new LinkedHashMap<String,List<Map<String,Object>>>();
        event.put("earlierEngineeringFindings", engineering);
        for (var area : earlier.entrySet()) {
            boolean inventory = ReviewPlan.inventory(area.getKey());
            var findings = new ArrayList<Map<String,Object>>();
            if (inventory) event.put("earlierSafeguardsEffectivenessUnverified", findings);
            else engineering.put(area.getKey(), findings);
            for (var entry : area.getValue()) {
                var row = object(json(entry));
                row.keySet().retainAll(inventory ? Set.of("evidenceKind", "title", "path", "line")
                        : Set.of("title", "path", "line", "priority", "recommendation", "verify", "impact", "confidence"));
                findings.add(row);
                rows.add(row);
            }
        }
        // Drop whole columns, never partial sentences or whole topics. The full final
        // observation is unchanged. Even an unusually large last turn must still fit.
        var result = json(event);
        for (var key : List.of("impact", "verify", "confidence", "recommendation", "path", "line", "priority")) {
            if (result.length() <= 4096) return result;
            event.put("earlierDetailsCondensed", true);
            rows.forEach(row -> row.remove(key));
            result = json(event);
        }
        if (result.length() <= 4096) return result;
        var counts = new TreeMap<String,Integer>();
        earlier.forEach((topic, list) -> counts.put(topic, list.size()));
        var compact = new TreeMap<>(current);
        compact.put("earlierObservationCountsOnly", counts);
        result = json(compact);
        return result.length() <= 4096 ? result : json(current);
    }
}
