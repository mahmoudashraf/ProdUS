package com.produs.review;

import java.util.List;

/** Overview always comes first. Only older approvals leave the order to the manager. */
record ReviewPlan(List<String> areas, boolean ordered, List<StudioSkill> skills, boolean catalog) {
    ReviewPlan(List<String> areas, boolean ordered, List<StudioSkill> skills) {
        this(areas, ordered, skills, false);
    }
    ReviewPlan(List<String> areas, boolean ordered) {
        this(areas, ordered, List.of());
    }
    static final int MAX_AREAS = 6;
    static boolean inventory(Object area) {
        return "CONTROLS".equals(area) || "SK_LIB_CONTROLS".equals(area);
    }

    boolean includesInventory() { return areas.stream().anyMatch(ReviewPlan::inventory); }
    boolean matchesChat(ReviewProperties config) {
        if (!config.repositoryChat()) return false;
        if (!catalog) return !config.catalogChat()
                && areas.equals(List.of(config.getRepositoryChatSkill()));
        var ids = skills.stream().map(s -> s.card().area()).toList();
        return config.isRepositoryChatPublished() ? ids.equals(ids.stream().sorted().toList())
                : ids.equals(config.getRepositoryChatCatalog());
    }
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
                || areas.stream().anyMatch(area -> area == null || !SUPPORTED.contains(area) && !StudioSkill.topic(area))
                || areas.stream().distinct().count() != areas.size()) throw ReviewJson.invalid();
        areas = List.copyOf(areas);
        skills = List.copyOf(skills);
        if (catalog) {
            if (!areas.equals(List.of(ChatSkills.TOPIC)) || !ordered) throw ReviewJson.denied();
            ChatSkills.catalog(skills.stream().map(StudioSkill::card).toList());
        } else if (!skills.isEmpty() && !skills.stream().map(s -> s.card().area()).toList()
                .equals(areas.stream().filter(StudioSkill::topic).toList())) throw ReviewJson.denied();
    }

    static ReviewPlan approved(List<String> requested, boolean repository) {
        if (requested == null) return LEGACY;
        if (!repository) throw ReviewJson.invalid();
        return new ReviewPlan(requested, true);
    }

    static ReviewPlan stored(String value) {
        return value == null ? LEGACY : new ReviewPlan(List.of(value.split(",", -1)), true);
    }

    static ReviewPlan restore(String value, String snapshot) {
        var plan = stored(value);
        if (snapshot == null) {
            if (plan.areas.stream().anyMatch(StudioSkill::topic)) throw ReviewJson.denied();
            return plan;
        }
        boolean catalog = snapshot.startsWith("{");
        var files = catalog ? ReviewJson.json(ReviewJson.object(snapshot).get(ChatSkills.MARKER)) : snapshot;
        if ("null".equals(files)) throw ReviewJson.denied();
        var result = new ReviewPlan(plan.areas, plan.ordered,
                ReviewJson.refs(files).stream().map(StudioSkill::parse).toList(),catalog);
        if (!snapshot.equals(result.snapshot())) throw ReviewJson.denied();
        return result;
    }

    String snapshot() {
        if (skills.isEmpty()) return null;
        var files = skills.stream().map(StudioSkill::markdown).toList();
        return ReviewJson.json(catalog ? java.util.Map.of(ChatSkills.MARKER,files) : files);
    }

    // Identifies only this selection, including order and full frozen Markdown.
    String selectionDigest() {
        if (skills.isEmpty()) return null;
        if (!ordered || !catalog && skills.size() != areas.size()) throw ReviewJson.denied();
        return ReviewJson.hash(snapshot());
    }

    boolean supportedBy(String digest) {
        if (skills.isEmpty()) return digest == null && ORIGINAL.containsAll(areas);
        return ordered && (catalog || skills.size() == areas.size()) && selectionDigest().equals(digest);
    }

    PhaseMethod method(String digest, String phase) {
        if (!supportedBy(digest)) throw ReviewJson.denied();
        if ("OVERVIEW".equals(phase)) return null;
        if (catalog) throw ReviewJson.denied();
        if (skills.isEmpty() && areas.contains(phase)) return null;
        return skills.stream().filter(s -> s.card().area().equals(phase)).findFirst()
                .orElseThrow(ReviewJson::denied).method();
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
