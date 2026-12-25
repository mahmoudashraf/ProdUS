package com.produs.review;

import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

import java.nio.charset.StandardCharsets;
import java.util.*;
import java.util.regex.Pattern;

import static com.produs.review.ReviewJson.*;

/** Deliberately small, flat front matter. No YAML constructors, includes or execution. */
record StudioSkill(Card card, String markdown) {
    record Card(String area, String name, String category, String description, String service, String digest) {}
    private static final Pattern ID = Pattern.compile("[A-Z]+(?:_[A-Z]+)*");
    private static final Map<String,Integer> FIELDS = Map.of(
            "id", 28, "name", 64, "category", 40, "description", 200, "service", 80);

    static boolean topic(String area) {
        return area != null && area.startsWith("SK_") && area.length() >= 5 && area.length() <= 31
                && ID.matcher(area.substring(3)).matches();
    }

    private static ResponseStatusException error(String message) {
        return new ResponseStatusException(HttpStatus.BAD_REQUEST, message);
    }

    static StudioSkill parse(String raw) {
        if (raw == null || raw.length() > 16384) throw error("Provide a SKILL.md file of at most 8 KB.");
        String file = raw.replace("\r\n", "\n").stripTrailing() + "\n";
        if (!StandardCharsets.UTF_8.newEncoder().canEncode(file) || file.getBytes(StandardCharsets.UTF_8).length > 8192
                || file.codePoints().anyMatch(c -> c != '\n' && (Character.isISOControl(c)
                || Character.getType(c) == Character.FORMAT || c == 0xfffd)))
            throw error("Use plain UTF-8 text, at most 8 KB, without hidden characters.");
        int end = file.indexOf("\n---\n", 4);
        if (!file.startsWith("---\n") || end < 0) throw error("Enclose the five header fields between --- lines.");
        var fields = new HashMap<String,String>();
        for (String line : file.substring(4, end).split("\n", -1)) {
            int colon = line.indexOf(':');
            String key = colon > 0 ? line.substring(0, colon) : "";
            if (!FIELDS.containsKey(key)) throw error("Use only id, name, category, description and service.");
            String value = line.substring(colon + 1).strip();
            if (fields.put(key, value) != null) throw error("Duplicate field: " + key);
            if (value.isEmpty() || value.length() > FIELDS.get(key) || value.matches(".*[<>].*"))
                throw error("Use 1 to " + FIELDS.get(key) + " plain characters for " + key + ".");
        }
        if (fields.size() != FIELDS.size()) throw error("Include id, name, category, description and service.");
        String id = fields.get("id");
        if (!topic("SK_" + id) || id.startsWith("SK_") || ReviewPlan.SUPPORTED.contains(id)
                || Set.of("OVERVIEW", "EVIDENCE", "SOURCE").contains(id))
            throw error("Choose a new ID with 2 to 28 uppercase letters and separating underscores.");
        String body = file.substring(end + 5);
        var headings = Pattern.compile("(?m)^## (.+)$").matcher(body);
        var required = new ArrayList<>(List.of("Objective", "Instructions", "Findings"));
        int start = -1;
        while (headings.find()) {
            if (start >= 0 && body.substring(start, headings.start()).isBlank())
                throw error("Complete each section before the next heading.");
            if (start < 0 && !body.substring(0, headings.start()).isBlank() || required.isEmpty()
                    || !required.removeFirst().equals(headings.group(1).strip()))
                throw error("Use ## Objective, ## Instructions and ## Findings, in that order.");
            start = headings.end();
        }
        if (!required.isEmpty() || body.substring(start).isBlank())
            throw error("Include nonempty ## Objective, ## Instructions and ## Findings sections.");
        return new StudioSkill(new Card("SK_" + id, fields.get("name"), fields.get("category"),
                fields.get("description"), fields.get("service"), hash(file)), file);
    }

    PhaseMethod method() {
        String slug = "studio-" + card.area().substring(3).toLowerCase(Locale.ROOT).replace('_','-');
        return new PhaseMethod(card.area(), slug, "1", card.digest(), markdown);
    }

    String preview() {
        var target = new ReviewRepository(new UUID(0,1), "GITHUB", "preview/example", "main", "0".repeat(40));
        var plan = new ReviewPlan(List.of(card.area()), true, List.of(this));
        var task = new CodexReadiness.Task(new UUID(0,2), new UUID(0,3), card.area(), List.of(),
                List.of(target.source().repositoryId()), List.of(target.source().repositoryId()),
                "Review the approved topic only.", plan, plan.selectionDigest());
        return RepositorySession.prompt(task, target).text();
    }
}
