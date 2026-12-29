package com.produs.review;

import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.server.ResponseStatusException;

import java.util.*;
import java.util.stream.Collectors;

final class StudioCatalog {
    private StudioCatalog() {}

    static boolean ready(JdbcTemplate db, ReviewProperties config) {
        return config.studioEnabled() && db.queryForObject("""
                select count(*) from review_pilot_budget where singleton=1 and pilot_id=? and binding_id=?
                and source_scope_hash=? and studio_seen_at=source_last_seen and studio_seen_at>?
                """, Integer.class, config.getPilotId(), config.getBindingId(),
                config.admissionScope(ReviewProperties.Mode.SOURCE), System.currentTimeMillis() - 30_000) == 1;
    }

    static List<StudioSkill.Card> offers(JdbcTemplate db, ReviewProperties config) {
        if (!ready(db, config)) return List.of();
        return db.query("""
                select area,published from review_skill_studio where published is not null order by area
                """, (rs, i) -> {
            var card = StudioSkill.parse(rs.getString(2)).card();
            if (!card.area().equals(rs.getString(1))) throw ReviewJson.denied();
            return card;
        });
    }

    static boolean matches(ReviewPlan plan, Map<String,String> digests) {
        return plan.skills().stream().map(StudioSkill::card)
                .collect(Collectors.toMap(StudioSkill.Card::area, StudioSkill.Card::digest))
                .equals(digests == null ? Map.of() : digests);
    }

    static List<StudioSkill.Card> chatOffers(JdbcTemplate db, ReviewProperties config) {
        if (!config.repositoryChat()) throw ReviewJson.denied();
        var published = offers(db,config);
        if (config.isRepositoryChatPublished())
            return published.stream().filter(card -> ChatSkills.eligible(card.area()))
                    .sorted(Comparator.comparing(StudioSkill.Card::area)).toList();
        var ids = config.catalogChat() ? config.getRepositoryChatCatalog() : List.of(config.getRepositoryChatSkill());
        return ids.stream().map(id -> published.stream().filter(card -> card.area().equals(id))
                .findFirst().orElseThrow(ReviewJson::denied)).toList();
    }

    // Called inside the owner approval transaction. Serialize with publish/disable,
    // not with worker execution; a job only reads its own immutable snapshot.
    static ReviewPlan bind(JdbcTemplate db, ReviewProperties config, ReviewPlan plan, Map<String,String> digests) {
        return bind(db, config, plan, digests, false);
    }

    static ReviewPlan bind(JdbcTemplate db, ReviewProperties config, ReviewPlan plan, Map<String,String> digests,
                           boolean catalog) {
        var requested = plan.areas().stream().filter(StudioSkill::topic).toList();
        if (catalog) {
            if (!config.repositoryChat() || !plan.areas().equals(List.of(ChatSkills.TOPIC))) throw ReviewJson.denied();
            requested = chatOffers(db,config).stream().map(StudioSkill.Card::area).toList();
            ChatSkills.validate(requested);
        }
        if (!requested.isEmpty()) {
            if (!ready(db, config)) throw stale();
            var locked = new HashMap<String,StudioSkill>();
            for (String area : requested.stream().sorted().toList()) {
                var body = db.queryForList("""
                        select published from review_skill_studio where area=? and published is not null for update
                        """, String.class, area);
                if (body.isEmpty()) throw stale();
                locked.put(area, StudioSkill.parse(body.getFirst()));
            }
            plan = new ReviewPlan(plan.areas(), true, requested.stream().map(locked::get).toList(),catalog);
            if (catalog && plan.snapshot().length()>100000) throw ReviewJson.denied();
        }
        if (!matches(plan, digests)) throw stale();
        return plan;
    }

    private static ResponseStatusException stale() {
        return new ResponseStatusException(HttpStatus.PRECONDITION_FAILED,
                "The available skills changed. Refresh and approve again. No review started.");
    }
}
