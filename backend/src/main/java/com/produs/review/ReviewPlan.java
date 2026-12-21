package com.produs.review;

import java.util.List;

/** Overview always comes first. Only older approvals leave the order to the manager. */
record ReviewPlan(List<String> areas, boolean ordered) {
    static final List<String> SUPPORTED = List.of("PERFORMANCE", "RELIABILITY", "MAINTAINABILITY",
            "DEVOPS", "ARCHITECTURE", "CONTROLS");
    // A missing selection (including a historical SQL NULL) never opts into a new capability.
    static final List<String> ORIGINAL = List.of("PERFORMANCE", "RELIABILITY");
    static final ReviewPlan LEGACY = new ReviewPlan(ORIGINAL, false);

    ReviewPlan {
        if (areas == null || areas.isEmpty() || areas.size() > SUPPORTED.size() || !ordered && !areas.equals(ORIGINAL)
                || areas.stream().anyMatch(area -> area == null || !SUPPORTED.contains(area))
                || areas.stream().distinct().count() != areas.size()) throw ReviewJson.invalid();
        areas = List.copyOf(areas);
    }

    static ReviewPlan approved(List<String> requested, boolean repository) {
        if (requested == null) return LEGACY;
        if (!repository) throw ReviewJson.invalid();
        return new ReviewPlan(requested, true);
    }

    static ReviewPlan stored(String value) {
        return value == null ? LEGACY : new ReviewPlan(List.of(value.split(",", -1)), true);
    }

    String encoded() { return ordered ? String.join(",", areas) : null; }

    int turns() { return 1 + areas.size(); }

    boolean permits(int step, String phase) {
        if (phase == null) return false;
        if (step == 1) return "OVERVIEW".equals(phase);
        return step >= 2 && step <= turns() &&
                (ordered ? areas.get(step - 2).equals(phase) : areas.contains(phase));
    }
}
