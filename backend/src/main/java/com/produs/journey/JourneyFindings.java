package com.produs.journey;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.produs.entity.User;
import com.produs.review.ReviewObservation;
import com.produs.review.ReviewObservation.Group;
import com.produs.review.ReviewObservation.Position;
import lombok.RequiredArgsConstructor;
import java.util.*;
import static com.produs.journey.JourneyData.*;
import static com.produs.journey.JourneyStore.*;

/** One locked journal operation. Never reuse report authority across requests. */
@RequiredArgsConstructor
final class JourneyFindings {
    private final ReviewObservation observations;
    private final User owner;
    private final Journal journal;
    private final Set<String> applied;
    private final Map<UUID,Map<Position,Group>> reports = new HashMap<>();
    private final Set<String> claimed = new HashSet<>();
    private final Set<Integer> references = new HashSet<>();

    private Group resolve(JsonNode data) {
        check(journal.product() != null);
        UUID review = id(data, "review");
        int step = num(data, "step", 0, 32), index = num(data, "index", 0, 32);
        boolean assessment = data.has("basis");
        if (assessment) check(step == 0 && "assessment".equals(data.path("basis").textValue()));
        var positions = reports.computeIfAbsent(review, key -> observations.groups(owner, journal.product(), key));
        return positions.get(new Position(step, index, assessment));
    }

    private ObjectNode link(JsonNode data, Group group) {
        var link = obj("review", id(data,"review"), "step", data.get("step"), "index", data.get("index"),
                "identity", group.identity());
        if (data.has("basis")) link.put("basis","assessment");
        if (!group.citations().isEmpty()) link.set("citations", JSON.valueToTree(group.citations()));
        return link;
    }

    ObjectNode accepted(JsonNode data) {
        var group = resolve(data);
        allow(group != null);
        int goal = journal.latest("goal").version();
        check(journal.entries().stream().noneMatch(e -> e.kind().equals("finding") && e.version() > goal
                && group.aliases().contains(e.data().path("identity").asText())));
        return link(data, group).put("text", text(data, "text", 500));
    }

    ObjectNode direct(JsonNode data) {
        var group = resolve(data);
        allow(group != null);
        current(Collections.disjoint(applied, group.aliases()));
        check(claimed.add(group.identity()));
        return link(data, group);
    }

    // Only one accepted note in a group can supply a plan. That same note can
    // support several steps in one approval (for example a test and its fix).
    boolean eligible(Entry entry) {
        if (journal.changedSince(entry.version(), "goal")) return false;
        var group = resolve(entry.data());
        return group != null && group.aliases().contains(entry.data().path("identity").asText())
                && Collections.disjoint(applied, group.aliases()) && claimed.add(group.identity());
    }

    void reference(Entry entry) {
        if (references.add(entry.version())) current(eligible(entry));
    }
}
