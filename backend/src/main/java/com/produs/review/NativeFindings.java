package com.produs.review;

import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStreamReader;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.*;

import static com.produs.review.ReviewJson.*;
import static java.nio.charset.StandardCharsets.UTF_8;
import static java.nio.file.LinkOption.NOFOLLOW_LINKS;

/** Verify final citations against the pinned checkout, without claiming which files Codex read. */
final class NativeFindings {
    // Keep space for all six remaining topics and the signed command receipt.
    private static final int MAX_OBSERVATION = 4096 - 224;
    private static final Set<String> METADATA = Set.of(".git", ".hg", ".svn", ".codex", ".agents", ".env");

    private NativeFindings() {}

    static Map<String,Object> schema() {
        var level = Map.of("type", "string", "enum", List.of("high", "medium", "low"));
        var fields = Map.of(
                "path", Map.of("type", "string", "minLength", 1, "description", "Exact repository-relative path"),
                "line", Map.of("type", "integer", "minimum", 1),
                "priority", level, "confidence", level,
                "title", prose(100), "impact", sentence(200), "reason", sentence(200),
                "recommendation", sentence(200), "verify", sentence(160), "service", prose(80));
        return schema(fields);
    }

    enum EvidenceKind {
        DOCUMENTED("Documented claim"), OBSERVED_CHECK("Check observed in source"),
        CI_DEFINITION("Configured CI step"), CI_ATTESTATION("Recorded CI attestation"),
        TEST_DEFINITION("Test definition"), TEST_RESULT("Recorded test result");

        final String label;
        EvidenceKind(String label) { this.label = label; }
    }

    static Map<String,Object> inventorySchema() {
        return schema(Map.of(
                "path", Map.of("type", "string", "minLength", 1, "description", "Exact repository-relative path"),
                "line", Map.of("type", "integer", "minimum", 1),
                "evidenceKind", Map.of("type", "string", "enum", EvidenceKind.values()),
                "title", prose(100), "reason", prose(200)));
    }

    private static Map<String,Object> schema(Map<String,?> fields) {
        var item = Map.of("type", "object", "additionalProperties", false,
                "properties", fields, "required", List.copyOf(fields.keySet()));
        return Map.of("type", "object", "additionalProperties", false, "required", List.of("findings"),
                "properties", Map.of("findings", Map.of("type", "array", "maxItems", 2, "items", item)));
    }

    private static Map<String,Object> sentence(int limit) {
        return Map.of("type","string","minLength",1,"maxLength",limit,
                "description","One complete sentence in plain language, preferably under 120 characters.",
                "pattern","^.*[^.?! ][.!?]$");
    }

    private static Map<String,Object> prose(int limit) {
        return Map.of("type", "string", "minLength", 1, "maxLength", limit);
    }

    static String validate(Path workspace, ReviewRepository target, String phase, String answer) throws IOException {
        if (answer == null || !Files.isDirectory(workspace, NOFOLLOW_LINKS)) throw invalid();
        var data = object(answer);
        if (data.size() != 1 || !(data.get("findings") instanceof List<?> rows) || rows.size() > 2) throw invalid();

        var numbers = new LinkedHashMap<String,Integer>();
        var findings = new ArrayList<Map<String,Object>>();
        var prose = new ArrayList<String>();
        for (var row : rows) {
            var fields = object(json(row));
            if (fields.containsKey("file")) throw invalid();
            String path = text(fields, "path", MAX_OBSERVATION);
            fields.remove("path");
            for (var value : fields.values()) {
                if (value instanceof String text) {
                    if (RepositoryCheckout.sensitive(text)) throw invalid();
                    prose.add(text);
                }
            }
            fields.put("file", numbers.computeIfAbsent(path, ignored -> numbers.size() + 1));
            findings.add(fields);
        }

        var files = new ArrayList<SourceReadiness.File>();
        for (var entry : numbers.entrySet()) {
            String path = entry.getKey();
            var cited = findings.stream().filter(row -> entry.getValue().equals(row.get("file")))
                    .map(row -> positive(row, "line")).toList();
            files.add(new SourceReadiness.File(entry.getValue(), path, lines(workspace, path, cited, prose)));
        }
        var indexed = new CodexReadiness.Answer(json(Map.of("findings", findings)), 0, 0);
        var checked = SourceReadiness.parse(indexed, phase, target.revision(), files, List.copyOf(numbers.values()));
        var observation = object(checked.finding());
        observation.put("paths", List.copyOf(numbers.keySet()));
        String result = json(observation);
        if (result.length() > MAX_OBSERVATION) throw invalid();
        return result;
    }

    private static List<String> lines(Path workspace, String path, List<Integer> cited, List<String> prose) throws IOException {
        // Never normalize away traversal or follow a link, even one pointing back into the export.
        if (path.contains("\\") || path.contains(":") || path.chars().anyMatch(Character::isISOControl)) throw invalid();
        Path file = workspace;
        for (String part : path.split("/", -1)) {
            String name = part.toLowerCase(Locale.ROOT);
            if (part.isEmpty() || part.equals(".") || part.equals("..") || METADATA.contains(name)
                    || name.startsWith(".env.") || RepositoryCheckout.sensitive(part)) throw invalid();
            file = file.resolve(part);
            if (Files.isSymbolicLink(file)) throw invalid();
        }
        if (!Files.isRegularFile(file, NOFOLLOW_LINKS)) throw invalid();
        var selected = new HashMap<Integer,String>();
        int count = 0;
        try (var stream = Files.newInputStream(file, NOFOLLOW_LINKS);
             var reader = new BufferedReader(new InputStreamReader(stream, UTF_8.newDecoder()))) {
            for (String line; (line = reader.readLine()) != null;) {
                if (line.indexOf('\0') >= 0 || line.contains("PRIVATE KEY-----")) throw invalid();
                // Check all decoded prose, even when the quote comes from another finding's file.
                String stripped = line.strip();
                if (stripped.length() >= 16) {
                    for (String value : prose) if (value.contains(stripped)) throw invalid();
                }
                count++;
                if (cited.contains(count)) {
                    if (RepositoryCheckout.sensitive(line)) throw invalid();
                    selected.put(count - 1, line);
                }
            }
        }
        // Preserve exact indices for SourceReadiness without allocating a list proportional to file size.
        int size = count;
        return new AbstractList<>() {
            @Override public int size() { return size; }
            @Override public String get(int index) { return selected.getOrDefault(Objects.checkIndex(index, size), ""); }
        };
    }
}
