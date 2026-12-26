package com.produs.journey;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.produs.entity.User;
import com.produs.review.ReviewObservation;
import com.produs.review.ReviewObservation.Citation;
import com.produs.review.ReviewObservation.Group;
import com.produs.review.ReviewObservation.OwnerSource;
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
    private final Map<UUID,Optional<OwnerSource>> ownerSources = new HashMap<>();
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

    String revision(JsonNode data) {
        var group=resolve(data);
        allow(group!=null && group.revision()!=null && group.revision().matches("[a-f0-9]{40}"));
        return group.revision();
    }

    private void unique(Set<String> aliases) {
        int goal = journal.latest("goal").version();
        check(journal.entries().stream().noneMatch(e -> e.kind().equals("finding") && e.version() > goal
                && aliases.contains(e.data().path("identity").asText())));
    }

    // Rebuild the same owner assertion on use. The coordinates are not a report position.
    private ObjectNode ownerNote(JsonNode data, JsonNode location) {
        check(journal.product() != null);
        UUID review = id(data, "review");
        String topic = text(data, "topic", 90);
        String issue = text(data, "text", 500);
        String path = text(location, "path", 240);
        int line = num(location, "line", 1, Integer.MAX_VALUE);
        // A citation must name one repository-relative path without resolving it on disk.
        check(path.equals(location.get("path").textValue()));
        for (var part : path.split("/", -1))
            check(part.matches("[A-Za-z0-9_@.+()\\[\\]-]+") && !part.equals(".") && !part.equals("..")
                    && !part.equalsIgnoreCase(".git"));

        var source = ownerSources.computeIfAbsent(review,
                key -> observations.ownerSource(owner, journal.product(), key)).orElse(null);
        if (source == null || !source.topics().contains(topic)
                || !source.revision().equals(journal.latest("goal").data().path("revision").textValue())) return null;
        String identity = hash(List.of("owner", journal.product(), source.repositoryId(), source.repository(),
                source.revision(), topic, path, line, issue));
        return obj("basis", "owner", "review", review, "topic", topic, "identity", identity, "text", issue,
                "repository", source.repository(), "revision", source.revision(),
                "citations", List.of(new Citation(0, 0, topic, path, line)));
    }

    ObjectNode accepted(JsonNode data) {
        if ("owner".equals(data.path("basis").textValue())) {
            exact(data, "basis review topic text path line");
            var note = ownerNote(data, data);
            allow(note != null);
            unique(Set.of(note.get("identity").textValue()));
            return note;
        }
        var group = resolve(data);
        allow(group != null);
        unique(group.aliases());
        var note = link(data, group).put("text", text(data, "text", 500));
        if (group.repository() != null && group.revision() != null)
            note.put("repository", group.repository()).put("revision", group.revision());
        return note;
    }

    ObjectNode triage(JsonNode data) {
        exact(data, data.has("basis") ? "review step index basis state" : "review step index state");
        var group = resolve(data);
        allow(group != null);
        unique(group.aliases());
        current(Collections.disjoint(applied, group.aliases()));
        return link(data, group).put("state", one(data, "state", "later", "dismissed", "open"));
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
        if (!entry.kind().equals("finding") || journal.changedSince(entry.version(), "goal")) return false;
        if ("owner".equals(entry.data().path("basis").textValue())) {
            var note = ownerNote(entry.data(), entry.data().at("/citations/0"));
            if (!entry.data().equals(note)) return false;
            String identity = note.get("identity").textValue();
            return !applied.contains(identity) && claimed.add(identity);
        }
        var group = resolve(entry.data());
        return group != null && group.aliases().contains(entry.data().path("identity").asText())
                && Collections.disjoint(applied, group.aliases()) && claimed.add(group.identity());
    }

    void reference(Entry entry) {
        if (references.add(entry.version())) current(eligible(entry));
    }

    boolean adviceOnly(Entry entry){
        if (!entry.kind().equals("finding") || journal.changedSince(entry.version(),"goal")
                || !entry.data().hasNonNull("identity")) return false;
        for (var citation : entry.data().path("citations"))
            if (java.util.Set.of("CONTROLS","SK_LIB_CONTROLS").contains(citation.path("topic").asText())) return false;
        // Only the actual approved note, never an alias or a legacy inventory item.
        for (var applied : journal.entries()) if (applied.kind().equals("apply") && applied.version()>entry.version())
            for (var step : applied.data().path("steps"))
                for (var ref : step.path("evidenceRefs"))
                    if (ref.asText().equals("e"+entry.version())) return true;
        return false;
    }
}
