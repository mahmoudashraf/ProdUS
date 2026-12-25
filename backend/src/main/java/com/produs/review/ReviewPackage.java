package com.produs.review;

import java.util.List;

/** Editable presets only. The grant binds the approved list, never the preset name. */
record ReviewPackage(String id, String title, String description, List<String> areas) {
    private static final List<ReviewPackage> PRESETS = List.of(
            new ReviewPackage("product", "Does my product really work?",
                    "Follow a customer action from the screen to saved data.",
                    List.of("LIVE_FUNCTIONS", "FEATURE_GAPS", "API_CONTRACTS", "CRITICAL_FLOW", "DATA_INTEGRITY")),
            new ReviewPackage("customers", "Get ready for customers",
                    "Check the main journey, product rules, integrations and failures.",
                    List.of("CRITICAL_FLOW", "BUSINESS_RULES", "INTEGRATIONS", "ERROR_RECOVERY", "TEST_GAPS")),
            new ReviewPackage("speed", "Make my product faster",
                    "Look for weight on the first page and delays behind it.",
                    List.of("FRONTEND_WEIGHT", "REQUEST_LATENCY", "SQL_QUERIES", "PERFORMANCE")),
            new ReviewPackage("experience", "Improve customer experience",
                    "Review blocked steps, unfinished screens and recovery in code only.",
                    List.of("CRITICAL_FLOW", "FEATURE_GAPS", "ERROR_RECOVERY")),
            new ReviewPackage("reliability", "Protect customer data and work",
                    "Check repeated actions, incomplete updates and recovery.",
                    List.of("RELIABILITY", "DATA_INTEGRITY", "INTEGRATIONS", "ERROR_RECOVERY")),
            new ReviewPackage("cleanup", "Simplify my codebase",
                    "Find competing implementations and unnecessary complexity.",
                    List.of("AI_CODE_CLEANUP", "CODE_SIZE", "MAINTAINABILITY", "ARCHITECTURE")),
            new ReviewPackage("production", "Prepare for production",
                    "Check tests, configuration, deployment and how failures are noticed.",
                    List.of("TEST_GAPS", "ENV_CONFIG", "DELIVERY_PIPELINE", "DEVOPS", "OBSERVABILITY")),
            new ReviewPackage("cost", "Reduce running costs",
                    "Find avoidable work and repeated calls without guessing a bill.",
                    List.of("RESOURCE_COST", "SQL_QUERIES", "INTEGRATIONS")),
            new ReviewPackage("ai", "Improve AI features",
                    "Trace real responses, failures and repeated model calls.",
                    List.of("LIVE_FUNCTIONS", "AI_QUALITY", "ERROR_RECOVERY", "RESOURCE_COST")),
            new ReviewPackage("payments", "Check checkout and payments",
                    "Follow totals, payment confirmation and order fulfilment.",
                    List.of("PAYMENTS", "BUSINESS_RULES", "DATA_INTEGRITY", "INTEGRATIONS", "TEST_GAPS")));

    static List<ReviewPackage> forCatalogue(List<String> available) {
        if (available != null && available.stream().anyMatch(StudioSkill::topic)
                && available.stream().noneMatch(ReviewPlan.SUPPORTED::contains))
            return PRESETS.stream().map(p -> new ReviewPackage(p.id, p.title, p.description,
                            p.areas.stream().map(StudioLibrary::area).toList()))
                    .filter(p -> available.containsAll(p.areas())).toList();
        if (available == null || !available.containsAll(ReviewPlan.PRODUCT)) return List.of();
        return PRESETS.stream().filter(p -> available.containsAll(p.areas())).toList();
    }
}
