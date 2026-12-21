package com.produs.review;

import com.produs.entity.User;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import java.util.*;
import static com.produs.review.ReviewJson.*;

/** Local read only. Keep citation coordinates, never worker prose or instructions, in plans. */
@Service @RequiredArgsConstructor
public class ReviewObservation {
    private final OwnerReviewStore store;
    private static final List<String> EXACT = List.of("path","line","title","reason","impact","recommendation",
            "verify","service","priority","confidence");

    public record Position(int step, int index, boolean assessment) {}
    public record Citation(int step, int index, String topic, String path, int line) {}
    public record Group(String identity, Set<String> aliases, List<Citation> citations) {
        public Group(String identity) { this(identity, Set.of(identity), List.of()); }
    }

    public String assessmentIdentity(User owner, UUID product, UUID review, int index) {
        return require(groups(owner, product, review), new Position(0, index, true));
    }
    public String identity(User owner, UUID product, UUID review, int step, int index) {
        return require(groups(owner, product, review), new Position(step, index, false));
    }
    private static String require(Map<Position,Group> groups, Position key) {
        var group = groups.get(key);
        if (group == null) throw denied();
        return group.identity();
    }

    public Map<Position,Group> groups(User owner, UUID product, UUID review) {
        var local = store.planningReport(owner, review);
        if (local == null || !product.equals(local.get("productId")) || !"completed".equals(local.get("outcome")))
            return Map.of();
        if (Boolean.TRUE.equals(local.get("archived"))) return assessments(local, product, review);
        if (local.get("sourceUpdates") instanceof List<?> rows) return source(rows, product, review);
        Map<Position,Group> result = new HashMap<>();
        if (local.get("evidenceUpdates") instanceof List<?> rows) {
            for (int step = 0; step < rows.size(); step++) {
                if (rows.get(step) instanceof Map<?,?> row)
                    result.put(new Position(step, 0, false), new Group(hash(json(List.of(product,review,step,0,row)))));
            }
        }
        return result;
    }

    private static Map<Position,Group> assessments(Map<String,Object> local, UUID product, UUID review) {
        // Retained summaries have no per-topic provenance. A mixed archive cannot prove
        // that an assessment excludes inventory, and cannot be used to bypass that boundary.
        if (local.get("reviewAreas") instanceof List<?> areas && areas.contains("CONTROLS")
                || !(local.get("timeline") instanceof List<?> timeline)) return Map.of();
        Map<Position,Group> result = new HashMap<>();
        for (int index = 0; index < timeline.size(); index++) {
            if (!(timeline.get(index) instanceof Map<?,?> event)
                    || !(event.get("summary") instanceof String summary) || summary.isBlank()) continue;
            var position = new Position(0, index, true);
            if ("proposal".equals(event.get("type")) && ("provisional".equals(event.get("status")) || "revised".equals(event.get("status"))))
                result.put(position, new Group(hash(json(List.of(product, review, "proposal", event.get("proposalId"), event.get("revision"), summary)))));
            if ("final".equals(event.get("type")) && "completed".equals(event.get("status")) && index == timeline.size()-1)
                result.put(position, new Group(hash(json(List.of(product, review, "final", summary)))));
        }
        return result;
    }

    private record Occurrence(Position position, String identity, Citation citation) {}

    private static Map<Position,Group> source(List<?> rows, UUID product, UUID review) {
        Map<Object,List<Occurrence>> matches = new LinkedHashMap<>();
        for (int step = 0; step < rows.size(); step++) {
            if (!(rows.get(step) instanceof Map<?,?> row) || !(row.get("topic") instanceof String topic)
                    || "CONTROLS".equals(topic) || !(row.get("findings") instanceof List<?> findings)) continue;
            for (int index = 0; index < findings.size(); index++) {
                if (!(findings.get(index) instanceof Map<?,?> item) || item.containsKey("evidenceKind")) continue;
                var position = new Position(step, index, false);
                // File numbers are local to a turn. Partial matches remain independent observations.
                var citation = item.get("path") instanceof String path && !path.isBlank()
                        && item.get("line") instanceof Integer line && line > 0
                        ? new Citation(step, index, topic, path, line) : null;
                boolean complete = citation != null && EXACT.stream().allMatch(k -> k.equals("line")
                        || item.get(k) instanceof String s && !s.isBlank());
                Object key = complete ? EXACT.stream().map(item::get).toList() : position;
                String original = hash(json(List.of(product, review, step, index, item)));
                matches.computeIfAbsent(key, ignored -> new ArrayList<>()).add(new Occurrence(position, original, citation));
            }
        }
        Map<Position,Group> result = new HashMap<>();
        for (var items : matches.values()) {
            // Preserve the first original identity and honor every pre-grouping ledger receipt.
            var group = new Group(items.getFirst().identity(),
                    Set.copyOf(items.stream().map(Occurrence::identity).toList()),
                    items.stream().map(Occurrence::citation).filter(Objects::nonNull).toList());
            for (var item : items) result.put(item.position(), group);
        }
        return result;
    }
}
