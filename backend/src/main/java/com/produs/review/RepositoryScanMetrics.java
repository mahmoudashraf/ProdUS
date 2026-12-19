package com.produs.review;

import com.fasterxml.jackson.core.JsonParser;
import com.fasterxml.jackson.core.JsonToken;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;

import java.io.IOException;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashSet;
import java.util.List;
import java.util.regex.Pattern;

import static com.produs.review.RepositoryScanGitHub.unavailable;

record RepositoryScanMetrics(int files, List<Hotspot> hotspots) {
    record Hotspot(String path, long bytes) {}

    static final int THRESHOLD = 64 * 1024;
    static final int MAX_FINDINGS = 10;
    static final int MAX_ENTRIES = 10_000;
    private static final ObjectMapper JSON = new ObjectMapper().enable(JsonParser.Feature.STRICT_DUPLICATE_DETECTION);
    private static final Pattern SHA = Pattern.compile("[a-f0-9]{40}");
    private static final Pattern SOURCE = Pattern.compile("(?i)([a-z0-9_@-][a-z0-9_.@-]*/)*[a-z0-9_@-][a-z0-9_.@-]*"
            + "\\.(java|kt|kts|tsx?|jsx?|mjs|cjs|py|go|rs|cs|rb|php|swift|sql|scala|vue|svelte|dart|c|cpp|h)");
    private static final Pattern EXCLUDED = Pattern.compile("(?i)(^|/)(node_modules|vendor|dist|build|target|generated|"
            + "coverage|third_party|out|fixtures?|__snapshots__)/|\\.(min|bundle|generated)\\.");

    static RepositoryScanMetrics measure(String expectedSha, byte[] body) {
        try (var parser = JSON.createParser(body)) {
            if (parser.nextToken() != JsonToken.START_OBJECT) throw unavailable();
            boolean verified = false;
            boolean complete = false;
            RepositoryScanMetrics metrics = null;
            while (parser.nextToken() == JsonToken.FIELD_NAME) {
                String field = parser.currentName();
                JsonToken value = parser.nextToken();
                switch (field) {
                    case "sha" -> verified = value == JsonToken.VALUE_STRING && expectedSha.equals(parser.getText());
                    case "truncated" -> complete = value == JsonToken.VALUE_FALSE;
                    case "tree" -> metrics = entries(parser);
                    default -> parser.skipChildren();
                }
            }
            if (!verified || !complete || metrics == null || parser.currentToken() != JsonToken.END_OBJECT
                    || parser.nextToken() != null) throw unavailable();
            return metrics;
        } catch (IOException malformed) {
            throw unavailable();
        }
    }

    // Stream one item at a time so the item budget also bounds work on a malformed tree.
    private static RepositoryScanMetrics entries(JsonParser parser) throws IOException {
        if (parser.currentToken() != JsonToken.START_ARRAY) throw unavailable();
        var paths = new HashSet<String>();
        var large = new ArrayList<Hotspot>();
        int files = 0;
        while (parser.nextToken() != JsonToken.END_ARRAY) {
            if (paths.size() >= MAX_ENTRIES || parser.currentToken() != JsonToken.START_OBJECT) throw unavailable();
            JsonNode entry = parser.readValueAsTree();
            String path = entry.path("path").textValue();
            String sha = entry.path("sha").textValue();
            if (path == null || path.isBlank() || !paths.add(path) || sha == null || !SHA.matcher(sha).matches())
                throw unavailable();
            String type = entry.path("type").textValue();
            String mode = entry.path("mode").textValue();
            if ("tree".equals(type) && "040000".equals(mode) || "commit".equals(type) && "160000".equals(mode)
                    || "blob".equals(type) && "120000".equals(mode)) continue;
            if (!"blob".equals(type) || !("100644".equals(mode) || "100755".equals(mode))) throw unavailable();
            var size = entry.path("size");
            if (!size.isIntegralNumber() || !size.canConvertToLong() || size.longValue() < 0) throw unavailable();
            if (path.length() > 200 || !SOURCE.matcher(path).matches() || EXCLUDED.matcher(path).find()) continue;
            files++;
            if (size.longValue() > THRESHOLD) large.add(new Hotspot(path, size.longValue()));
        }
        large.sort(Comparator.comparingLong(Hotspot::bytes).reversed().thenComparing(Hotspot::path));
        return new RepositoryScanMetrics(files, large.stream().limit(MAX_FINDINGS).toList());
    }
}
