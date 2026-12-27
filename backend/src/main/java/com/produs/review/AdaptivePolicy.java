package com.produs.review;

import java.util.List;
import java.util.Map;

import static com.produs.review.ReviewJson.*;

/** Only an explicitly pinned release can request adaptive SOURCE decisions. */
final class AdaptivePolicy {
    static final Map<String,String> PROFILE = Map.of(
            "id", "adaptive.v1",
            "decisionDigest", "sha256:2b16dbcd8d51fef21b2b7eaeb84a9bd4489dde819bc42da7a0d8d10edb9ff1f5",
            "outcomeDigest", "sha256:92627cf45f2b1de6169c65ffec5712cc08572ba44f1b90b126b6cd2237517198");
    static final int MAX_RESULTS = 12;
    static final int MAX_RECHECKS = 2;
    static final int LEGACY_RESULTS = 2;
    private static final Map<String,String> DISCOVERY = Map.of(
            "id", "adaptive.v2",
            "decisionDigest", "sha256:0d8a5afa25abdf04806bcab06e6843e1aa35ea7dbc78fbf278380452a5e576c9",
            "outcomeDigest", PROFILE.get("outcomeDigest"));

    static Map<String,String> profile(ReviewProperties config) {
        return config.isAdaptiveDiscovery() ? DISCOVERY : PROFILE;
    }

    static final long DECISION_MS = 30_000;
    static final long RECONCILE_MS = 15_000;

    private AdaptivePolicy() {}

    static int optional(int skills) {
        if (skills < 1 || skills > ReviewPlan.MAX_AREAS) throw invalid();
        return skills < 6 ? 1 : 0;
    }

    static long needed(ReviewProperties config, int remainingTurns, int decisions) {
        if (remainingTurns < 0 || remainingTurns > 7 || decisions < 0 || decisions > 6) throw denied();
        return remainingTurns * (long) config.repositoryBudget().windowMillis()
                + decisions * DECISION_MS + RECONCILE_MS;
    }

    static long needed(ReviewProperties config, int skills) {
        int steers = skills + optional(skills);
        return needed(config, 1 + steers, steers);
    }

    static boolean fits(ReviewProperties config, int skills) {
        return config.adaptive() && needed(config,skills) < 1000L * config.getAdaptiveDeadlineSeconds();
    }

    static String pin(ReviewProperties config) {
        if (!config.adaptive()) throw denied();
        return hash(json(List.of(profile(config), config.authority(), config.getManagerProjection(),
                config.getAdaptiveDeadlineSeconds(), config.getAdaptiveTurnSeconds(), config.getAdaptiveMaxEventBytes(),
                config.repositoryBudget().micros, DECISION_MS, RECONCILE_MS, 6, 1)));
    }

    static int maxAreas(ReviewProperties config, int skills, int availableMicros) {
        for (int n = Math.min(skills,6); n > 0; n--)
            if (fits(config, n) && (1 + n + optional(n)) * config.repositoryBudget().micros <= availableMicros)
                return n;
        return 0;
    }

    static void approve(ReviewProperties config, ReviewPlan plan, String pin, boolean retain, boolean verification) {
        if (!config.adaptive()) {
            if (pin != null) throw denied();
            return;
        }
        int n = plan.areas().size();
        if (!retain || verification || plan.includesInventory() || !plan.ordered()
                || !plan.areas().stream().allMatch(StudioSkill::topic)
                || !pin(config).equals(pin) || !fits(config,n)) throw denied();
    }
}
