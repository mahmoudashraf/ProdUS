package com.produs.review;

import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.core.env.Environment;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import java.util.UUID;
import java.util.regex.Pattern;

/** Bootstrap only. Workers and subsequent approvals read snapshots, not the seed files. */
@Component
class StudioLibrary implements ApplicationRunner {
    private final JdbcTemplate db;
    private final Environment environment;
    private final ReviewProperties config;

    StudioLibrary(JdbcTemplate db, Environment environment, ReviewProperties config) {
        this.db = db;
        this.environment = environment;
        this.config = config;
    }

    @Override
    @Transactional
    public void run(ApplicationArguments args) {
        if (!environment.matchesProfiles("test") && !config.isWorkerEnabled() && (config.isOwnerEnabled() && config.studioEnabled()
                || environment.matchesProfiles("dev"))) seed(db);
    }

    static void seed(JdbcTemplate db) {
        for (var method : PhaseMethod.ALL) {
            String area = area(method.phase());
            if (!db.queryForList("select area from review_skill_studio where area=?", String.class, area).isEmpty())
                continue; // Never republish a disabled skill or replace an administrator's edits.
            var skill = convert(method);
            skill.preview();
            db.update("""
                    insert into review_skill_studio(area,draft,published,edit_token,edited_by,edited_at)
                    values(?,?,?,?,?,current_timestamp)
                    """, area, skill.markdown(), skill.markdown(), UUID.randomUUID(), new UUID(0,0));
        }
    }

    static String area(String original) { return "SK_LIB_" + original; }

    static String original(String area) {
        if (area.startsWith("SK_LIB_") && ReviewPlan.SUPPORTED.contains(area.substring(7)))
            return area.substring(7);
        return area;
    }

    static StudioSkill convert(PhaseMethod method) {
        String raw = method.instructions(); // verifies the release SHA before conversion
        String body = raw.substring(raw.indexOf("\n---\n", 4) + 5).strip();
        String name = body.substring(2, body.indexOf('\n')).replaceFirst(" review$", "");
        String summary = raw.lines().filter(s -> s.startsWith("description: ")).findFirst()
                .orElseThrow().substring(13).split("\\. ", 2)[0].replaceFirst("\\.$", "") + ".";
        var suggested = Pattern.compile("Suggested service when appropriate: ([^.]+)").matcher(body);
        String service = suggested.find() ? suggested.group(1) : switch (method.phase()) {
            case "PERFORMANCE" -> "Application performance";
            case "RELIABILITY" -> "Reliability review";
            case "ARCHITECTURE" -> "Architecture readiness review";
            case "MAINTAINABILITY" -> "Code refactor";
            case "DEVOPS" -> "CI/CD setup";
            case "CONTROLS" -> "Evidence review";
            default -> throw new IllegalStateException(method.phase());
        };
        String category = switch (method.phase()) {
            case "PERFORMANCE", "SQL_QUERIES", "REQUEST_LATENCY", "FRONTEND_WEIGHT", "RESOURCE_COST" -> "Performance";
            case "ERROR_RECOVERY", "RELIABILITY", "DATA_INTEGRITY", "TEST_GAPS", "INTEGRATIONS" -> "Reliability";
            case "CONTROLS", "DELIVERY_PIPELINE", "DEVOPS", "OBSERVABILITY", "ENV_CONFIG" -> "Operations";
            case "ARCHITECTURE", "MAINTAINABILITY", "CODE_SIZE", "AI_CODE_CLEANUP" -> "Code quality";
            default -> "Product experience";
        };
        String report = method.phase().equals("CONTROLS")
                ? "Cite documented evidence only. Do not assess effectiveness or recommend fixes."
                : "Cite the affected file and line, explain impact, suggest a change and how to verify it.";
        return StudioSkill.parse("""
                ---
                id: LIB_%s
                name: %s
                category: %s
                description: %s
                service: %s
                ---
                ## Objective
                %s

                ## Instructions
                %s

                ## Findings
                %s
                """.formatted(method.phase(), name, category, summary, service, summary, body, report));
    }
}
