package com.produs.review;

import java.util.List;

/** Overview always comes first. Only older approvals leave the order to the manager. */
record ReviewPlan(List<String> areas, boolean ordered) {
    static final int MAX_AREAS = 6;
    static final List<String> ENGINEERING = List.of("PERFORMANCE", "RELIABILITY", "MAINTAINABILITY",
            "DEVOPS", "ARCHITECTURE", "CONTROLS");
    static final List<String> IMPROVEMENTS = List.of("SQL_QUERIES", "REQUEST_LATENCY", "CODE_SIZE",
            "FRONTEND_WEIGHT", "DELIVERY_PIPELINE");
    static final List<String> PRODUCT = List.of(
            "LIVE_FUNCTIONS", "FEATURE_GAPS", "API_CONTRACTS", "CRITICAL_FLOW", "DATA_INTEGRITY",
            "BUSINESS_RULES", "TEST_GAPS", "AI_CODE_CLEANUP", "ERROR_RECOVERY", "OBSERVABILITY",
            "ENV_CONFIG", "INTEGRATIONS", "AI_QUALITY", "PAYMENTS", "RESOURCE_COST");
    static final List<String> ELEVEN = java.util.stream.Stream.concat(
            ENGINEERING.stream(), IMPROVEMENTS.stream()).toList();
    static final List<String> SUPPORTED = java.util.stream.Stream.concat(
            ELEVEN.stream(), PRODUCT.stream()).toList();
    // A missing selection (including a historical SQL NULL) never opts into a new capability.
    static final List<String> ORIGINAL = List.of("PERFORMANCE", "RELIABILITY");
    static final ReviewPlan LEGACY = new ReviewPlan(ORIGINAL, false);

    ReviewPlan {
        if (areas == null || areas.isEmpty() || areas.size() > MAX_AREAS || !ordered && !areas.equals(ORIGINAL)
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

    boolean focused() { return areas.stream().anyMatch(a -> !ENGINEERING.contains(a)); }

    boolean permits(int step, String phase) {
        if (phase == null) return false;
        if (step == 1) return "OVERVIEW".equals(phase);
        return step >= 2 && step <= turns() &&
                (ordered ? areas.get(step - 2).equals(phase) : areas.contains(phase));
    }
}
