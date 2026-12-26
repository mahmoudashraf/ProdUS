package com.produs.review;

import com.produs.entity.User;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;
import java.util.*;
import static com.produs.review.ReviewJson.*;

/** Local read only. Keep citation coordinates, never worker prose or instructions, in plans. */
@Service
public class ReviewObservation {
    private final OwnerReviewStore store;
    private final ReviewGrants grants;
    private final ProductReviewFindings records;
    private static final List<String> EXACT = List.of("path","line","title","reason","impact","recommendation",
            "verify","service","priority","confidence");

    public ReviewObservation(OwnerReviewStore store) {
        this(store, null);
    }

    ReviewObservation(OwnerReviewStore store, ReviewGrants grants) {
        this(store, grants, null);
    }

    @Autowired
    ReviewObservation(OwnerReviewStore store, ReviewGrants grants, ProductReviewFindings records) {
        this.store = store;
        this.grants = grants;
        this.records = records;
    }

    public List<Map<String,Object>> saved(User owner, UUID product) {
        return records == null ? List.of() : records.list(owner,product,null);
    }

    // Reuse the same citation groups for the product overview as for accepting a finding.
    public static Map<Position,Group> savedGroups(UUID product, Map<String,Object> report) {
        if (!product.equals(report.get("productId")) || !"complete".equals(report.get("result"))
                || !(report.get("ref") instanceof UUID ref) || !(report.get("sourceUpdates") instanceof List<?> rows))
            return Map.of();
        return source(rows,product,ref,report.get("source") instanceof ReviewSource pin ? pin : null);
    }

    public record Position(int step, int index, boolean assessment) {}
    public record Citation(int step, int index, String topic, String path, int line) {}
    public record Group(String identity, Set<String> aliases, List<Citation> citations, String repository, String revision) {
        public Group(String identity, Set<String> aliases, List<Citation> citations) {
            this(identity, aliases, citations, null, null);
        }
        public Group(String identity) { this(identity, Set.of(identity), List.of()); }
    }
    public record OwnerSource(UUID repositoryId, String repository, String revision, List<String> topics) {}

    public static boolean canVerifyTopic(String topic) {
        return topic != null && !ReviewPlan.inventory(topic) &&
                (ReviewPlan.SUPPORTED.contains(topic) || StudioSkill.topic(topic));
    }

    public static boolean migratedTopic(String previous, String current) {
        return canVerifyTopic(previous) && ReviewPlan.SUPPORTED.contains(previous)
                && StudioLibrary.area(previous).equals(current);
    }

    private static boolean completed(Map<String,Object> local, UUID product) {
        return local != null && product != null && product.equals(local.get("productId"))
                && "completed".equals(local.get("outcome")) && "completed".equals(local.get("jobState"));
    }

    public Map<String,Object> completedRecheck(User owner, UUID product, UUID review) {
        if (review == null) throw denied();
        var local = store.planningReport(owner, review);
        if (!completed(local, product) || !Boolean.FALSE.equals(local.get("archived"))
                || local.get("verification") == null) throw denied();
        return local;
    }

    private boolean canPlan(Map<String,Object> local, UUID review) {
        if (local.get("verification") != null || Boolean.TRUE.equals(local.get("verificationReview"))) return false;
        if (!Boolean.TRUE.equals(local.get("archived")) || !local.containsKey("source")) return true;
        // An expired source report omits the brief. Check the same owned grant, not its timeline.
        if (grants == null) return false;
        try {
            return grants.lock(review.toString()).verificationContext() == null;
        } catch (ResponseStatusException withdrawn) {
            return false;
        }
    }

    // The report authorizes a pin and topics, never an attributed finding or a new checkout.
    public Optional<OwnerSource> ownerSource(User owner, UUID product, UUID review) {
        var local = store.planningReport(owner, review);
        if (!completed(local, product) || local.get("scanId") != null
                || !(local.get("source") instanceof ReviewSource source) || source.repositoryId() == null
                || !"GITHUB".equals(source.provider()) || !(local.get("reviewAreas") instanceof List<?> areas)
                || grants == null || !canPlan(local, review)) return Optional.empty();
        var topics = areas.stream().filter(String.class::isInstance).map(String.class::cast)
                .filter(ReviewObservation::canVerifyTopic).toList();
        if (topics.isEmpty()) return Optional.empty();
        // ReviewSource omits visibility. Resolve only this evidence ID against the current owner/product binding.
        try {
            var pin = grants.connectedSource(owner.getId(), product, null, List.of(source.repositoryId()));
            if (pin.privateRepositoryId() != null || !pin.source().equals(source)) return Optional.empty();
        } catch (ResponseStatusException withdrawn) {
            return Optional.empty();
        }
        return Optional.of(new OwnerSource(source.repositoryId(), source.repository(), source.revision(), topics));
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
        var retained = records == null ? List.<Map<String,Object>>of() : records.list(owner,product,review);
        if (!retained.isEmpty()) {
            var record = retained.getFirst();
            var groups = new HashMap<Position,Group>();
            if ("complete".equals(record.get("result")) && record.get("sourceUpdates") instanceof List<?> rows)
                groups.putAll(source(rows, product, review, (ReviewSource)record.get("source")));
            if ("chat".equals(record.get("origin"))) return groups;
            var archived = store.planningReport(owner,review);
            if (completed(archived,product) && Boolean.TRUE.equals(archived.get("archived")))
                groups.putAll(assessments(archived,product,review));
            return groups;
        }
        var local = store.planningReport(owner, review);
        if (local == null || Boolean.TRUE.equals(local.get("retainsFindings"))
                || !product.equals(local.get("productId")) || !"completed".equals(local.get("outcome"))
                || !canPlan(local, review))
            return Map.of();
        if (Boolean.TRUE.equals(local.get("archived"))) return assessments(local, product, review);
        if (local.get("sourceUpdates") instanceof List<?> rows)
            return source(rows, product, review, local.get("source") instanceof ReviewSource pin ? pin : null);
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
        if (local.get("reviewAreas") instanceof List<?> areas && areas.stream().anyMatch(ReviewPlan::inventory)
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

    private record Occurrence(Position position, String identity, String original, Citation citation) {}

    private static Map<Position,Group> source(List<?> rows, UUID product, UUID review, ReviewSource pin) {
        Map<Object,List<Occurrence>> matches = new LinkedHashMap<>();
        for (int step = 0; step < rows.size(); step++) {
            if (!(rows.get(step) instanceof Map<?,?> row) || !(row.get("topic") instanceof String topic)
                    || ReviewPlan.inventory(topic) || !(row.get("findings") instanceof List<?> findings)) continue;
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
                String identity = row.get("identities") instanceof List<?> ids && index < ids.size()
                        && ids.get(index) instanceof String stable ? stable : original;
                matches.computeIfAbsent(key, ignored -> new ArrayList<>()).add(new Occurrence(position, identity, original, citation));
            }
        }
        Map<Position,Group> result = new HashMap<>();
        for (var items : matches.values()) {
            var aliases = new HashSet<String>();
            for (var item : items) {
                aliases.add(item.identity());
                aliases.add(item.original());
            }
            var group = new Group(items.getFirst().identity(),
                    Set.copyOf(aliases),
                    items.stream().map(Occurrence::citation).filter(Objects::nonNull).toList(),
                    pin == null ? null : pin.repository(), pin == null ? null : pin.revision());
            for (var item : items) result.put(item.position(), group);
        }
        return result;
    }
}
