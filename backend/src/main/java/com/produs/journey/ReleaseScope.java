package com.produs.journey;

import com.fasterxml.jackson.databind.node.ObjectNode;
import com.produs.review.ConnectedRepositories;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

import java.util.List;
import static com.produs.journey.JourneyData.*;
import static com.produs.journey.JourneyStore.*;

/** The release label is owner-supplied; the actual code and open blockers are not. */
@Component
@RequiredArgsConstructor
class ReleaseScope {
    private final JdbcTemplate db;
    private final ConnectedRepositories repositories;

    private ObjectNode snapshot(Journal j) {
        var pins = repositories.releaseRevisions(j.owner(), j.product());
        var blockers = db.query("""
                select id, severity, current_state, updated_at from scanner_risk_threads
                where product_profile_id=? and severity in ('HIGH','CRITICAL')
                  and current_state not in ('ACCEPTED_RISK','FALSE_POSITIVE','FIXED_BY_LATEST_SCAN')
                order by id
                """, (rs, n) -> List.of(rs.getString(1), rs.getString(2), rs.getString(3),
                        rs.getTimestamp(4).toLocalDateTime().toString()), j.product());
        var profile = db.queryForObject("select updated_at from product_profiles where id=? and owner_id=?",
                java.sql.Timestamp.class, j.product(), j.owner());
        return obj("version", hash(List.of(j.product(), String.valueOf(profile), pins, blockers)),
                "code", hash(pins), "blockers", blockers.size(),
                "revisions", pins.stream().map(pin -> pin.substring(pin.indexOf(':') + 1)).toList());
    }

    ObjectNode fact(Journal j, ObjectNode input) {
        var result = ValidationRules.fact(input);
        if (j.product() != null && "recovery".equals(result.path("topic").asText())) {
            var scope = snapshot(j);
            if (!scope.path("revisions").isEmpty() || input.has("code"))
                current(scope.get("code").equals(input.get("code")));
            result.set("code", scope.get("code"));
        }
        return result;
    }

    private boolean sameCode(Entry recovery, ObjectNode scope) {
        return recovery != null && (scope.get("code").equals(recovery.data().get("code"))
                || (!recovery.data().has("code") && scope.path("revisions").isEmpty()));
    }

    ObjectNode decide(Journal j, ObjectNode input) {
        var decision = ValidationRules.decision(j, input);
        if (j.product() == null) return decision;
        var scope = snapshot(j);
        var outcome = decision.path("outcome").asText();
        if ("limited-pilot".equals(outcome) || "proceed".equals(outcome)) {
            current(scope.get("version").equals(input.get("scopeVersion")));
            current(sameCode(ValidationRules.latestRecovery(j), scope));
            if ("proceed".equals(outcome)) check(scope.path("blockers").asInt() == 0);
        }
        decision.set("releaseScope", scope);
        return decision;
    }

    void describe(Journal j, ObjectNode response) {
        if (j.product() == null) return;
        var scope = snapshot(j);
        response.set("releaseScope", scope);
        if (response.has("recovery") && !sameCode(ValidationRules.latestRecovery(j), scope))
            ((ObjectNode)response.get("recovery")).put("confirmed", false);
        var decision = j.last("decision");
        if (decision == null || JourneyOutcomes.stopped(j)) return;
        if (!scope.get("version").equals(decision.data().at("/releaseScope/version"))) {
            response.put("scopeChanged", true);
            response.put("next", "Review your launch decision. The product, code or open findings have changed.");
            ((ObjectNode)response.get("safeSummary")).put("outcome", "revisit");
        }
    }
}
