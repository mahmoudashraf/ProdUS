package com.produs.review;

import org.springframework.jdbc.core.JdbcTemplate;

import java.util.*;

import static com.produs.review.ReviewJson.*;

/** The final is the last accepted output. ReviewOutputs checks its proposal revisions at commit. */
final class ReviewArchiveTimeline {
    private static final Set<String> PROPOSAL = Set.of("type", "proposalId", "revision", "status", "evidenceRefs", "summary");
    private static final Set<String> FINAL = Set.of("type", "status", "summary", "coverage", "gaps", "proposals");

    private ReviewArchiveTimeline() {}

    static List<Map<String, Object>> read(JdbcTemplate db, String ref) {
        var timeline = db.query("""
                select o.payload from review_outputs o where o.grant_ref=? and
                    (o.ordinal=(select max(f.ordinal) from review_outputs f where f.grant_ref=o.grant_ref)
                    or (o.proposal_id is not null and not exists (
                        select 1 from review_outputs p where p.grant_ref=o.grant_ref
                        and p.proposal_id=o.proposal_id and p.revision>o.revision)))
                order by o.ordinal
                """, (rs, i) -> object(rs.getString(1)), ref);
        if (timeline.isEmpty()) throw denied();
        var last = timeline.getLast();
        if (!"final".equals(last.get("type")) || !"completed".equals(last.get("status"))
                || !(last.get("coverage") instanceof List<?> coverage) || coverage.isEmpty()
                || !(last.get("gaps") instanceof List<?> gaps) || !gaps.isEmpty()
                || !(last.getOrDefault("proposals", List.of()) instanceof List<?> proposals)) throw denied();
        last.keySet().retainAll(FINAL);

        // Missing output must not turn an older, superseded proposal into the final advice.
        var expected = new HashSet<>(proposals);
        if (expected.size() != proposals.size()) throw denied();
        for (var item : timeline.subList(0, timeline.size() - 1)) {
            if (!"proposal".equals(item.get("type")) || !(item.get("status") instanceof String)
                    || !(item.get("evidenceRefs") instanceof List<?> refs) || !coverage.containsAll(refs)) throw denied();
            var version = Map.of("id", id(item, "proposalId"), "revision", positive(item, "revision"));
            if (!expected.remove(version)) throw denied();
            item.keySet().retainAll(PROPOSAL);
        }
        if (!expected.isEmpty()) throw denied();
        return timeline;
    }
}
