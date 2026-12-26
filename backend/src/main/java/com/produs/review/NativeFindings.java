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
    private static final int MAX_OBSERVATION = 4096 - 288;
    private static final Set<String> METADATA = Set.of(".git", ".hg", ".svn", ".codex", ".agents", ".env");
    private static final List<String> OUTCOMES = List.of("supported", "still-open", "inconclusive");
    private static final List<String> RELATIONS = List.of("supports","revises","contradicts","insufficient");
    private static final int PROOF_PATH_LIMIT = 512;
    private static final int MIN_REASON = 12;
    private static final int MAX_REASON = 200;
    private static final Map<String,Object> PATH = Map.of("type", "string", "minLength", 1,
            "description", "Exact repository-relative path");
    private static final Map<String,Object> LINE = Map.of("type", "integer", "minimum", 1);

    private NativeFindings() {}

    static Map<String,Object> schema() {
        var level = Map.of("type", "string", "enum", List.of("high", "medium", "low"));
        var fields = Map.of(
                "path", PATH, "line", LINE,
                "priority", level, "confidence", level,
                "title", prose(100), "impact", sentence(200), "reason", sentence(200),
                "recommendation", sentence(200), "verify", sentence(160), "service", prose(80));
        return schema(fields);
    }

    enum EvidenceKind {
        DOCUMENTED("Documented claim"), OBSERVED_CHECK("Check observed in source"),
        CI_DEFINITION("Verification step defined"), CI_ATTESTATION("Recorded CI attestation"),
        TEST_DEFINITION("Test definition"), TEST_RESULT("Recorded test result");

        final String label;
        EvidenceKind(String label) { this.label = label; }
    }

    static Map<String,Object> inventorySchema() {
        return schema(Map.of(
                "path", PATH, "line", LINE,
                "evidenceKind", Map.of("type", "string", "enum", EvidenceKind.values()),
                "title", prose(100), "reason", prose(200)));
    }

    static Map<String,Object> followUpSchema() {
        return closed(Map.of("revisions",Map.of("type","array","minItems",1,"maxItems",2,
                "items",closed(Map.of("ref",prose(128),"revision",LINE,
                        "relation",Map.of("type","string","enum",RELATIONS),
                        "reason",sentence(200),"path",Map.of("type","string","maxLength",PROOF_PATH_LIMIT),
                        "line",Map.of("type","integer","minimum",0))))));
    }

    static String validateTurn(Path workspace, ReviewRepository target, CodexReadiness.Task task, String answer,
                               boolean verification) throws IOException {
        if (task.adaptive()==null || !task.adaptive().followUp())
            return validate(workspace,target,task.phase(),answer,verification);
        if (verification || answer==null || !Files.isDirectory(workspace,NOFOLLOW_LINKS)) throw invalid();
        var data=object(answer);
        var targets=task.adaptive().targets();
        if (data.size()!=1 || !(data.get("revisions") instanceof List<?> revisions)
                || revisions.size()!=targets.size()) throw invalid();
        for (int i=0;i<targets.size();i++) {
            var row=object(json(revisions.get(i)));
            if (!row.keySet().equals(Set.of("ref","revision","relation","reason","path","line"))
                    || !id(row,"ref").equals(targets.get(i).get("ref"))
                    || !Integer.valueOf(positive(row,"revision")).equals(targets.get(i).get("revision"))
                    || !RELATIONS.contains(row.get("relation"))) throw invalid();
            String reason=text(row,"reason",MAX_REASON);
            if (reason.chars().anyMatch(Character::isISOControl) || RepositoryCheckout.sensitive(reason)) throw invalid();
            if ("insufficient".equals(row.get("relation"))) {
                if (!"".equals(row.get("path")) || !Integer.valueOf(0).equals(row.get("line"))) throw invalid();
            } else {
                int line=positive(row,"line");
                var source=lines(workspace,verificationPath(row),List.of(line),List.of(reason));
                if (line>source.size() || source.get(line-1).isBlank()) throw new SourceReadiness.UnusableCitation();
            }
        }
        return bounded(Map.of("topic",task.phase(),"revision",target.revision(),"findings",List.of(),
                "focus",List.of(),"paths",List.of(),"revisions",revisions));
    }

    static Map<String,Object> verificationSchema(String phase) {
        if ("OVERVIEW".equals(phase)) return closed(Map.of("findings",
                Map.of("type", "array", "maxItems", 0, "items", Map.of("type", "string"))));
        return closed(Map.of("verification", closed(Map.of(
                "outcome", Map.of("type", "string", "enum", OUTCOMES),
                "path", Map.of("type", "string", "minLength", 1, "maxLength", PROOF_PATH_LIMIT,
                        "description", "Exact repository-relative path in the target"), "line", LINE,
                "reason", Map.of("type", "string", "minLength", MIN_REASON, "maxLength", MAX_REASON,
                        "description", "Explain how the cited source bears on the regression and acceptance criteria.")))));
    }

    private static Map<String,Object> closed(Map<String,?> fields) {
        return Map.of("type", "object", "additionalProperties", false,
                "properties", fields, "required", List.copyOf(fields.keySet()));
    }

    private static Map<String,Object> schema(Map<String,?> fields) {
        return closed(Map.of("findings", Map.of("type", "array", "maxItems", 2, "items", closed(fields))));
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
        return validate(workspace, target, phase, answer, false);
    }

    static String validate(Path workspace, ReviewRepository target, String phase, String answer,
                           boolean verification) throws IOException {
        if (answer == null || !Files.isDirectory(workspace, NOFOLLOW_LINKS)) throw invalid();
        var data = object(answer);
        if (verification && !"OVERVIEW".equals(phase)) return verdict(workspace, target, phase, data);
        if (data.size() != 1 || !(data.get("findings") instanceof List<?> rows)
                || rows.size() > (verification ? 0 : 2)) throw invalid();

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
        return bounded(observation);
    }

    private static String verdict(Path workspace, ReviewRepository target, String phase,
                                  Map<String,Object> data) throws IOException {
        // A signed verification requires an explicit decision and one checkable source citation.
        // Neither missing findings nor the wording of the rationale is a verdict.
        if (!ReviewObservation.canVerifyTopic(phase)
                || data.size() != 1 || !(data.get("verification") instanceof Map<?,?> row)) throw invalid();
        var fields = object(json(row));
        if (fields.size() != 4 || !OUTCOMES.contains(id(fields, "outcome"))) throw invalid();
        String path = verificationPath(fields);
        int line = positive(fields, "line");
        String reason = text(fields, "reason", MAX_REASON);
        if (reason.strip().length() < MIN_REASON || reason.chars().anyMatch(Character::isISOControl)
                || RepositoryCheckout.sensitive(reason)
                || reason.matches(".*(sk-proj-|ghp_|AKIA)[a-zA-Z0-9_-]{12,}.*")) throw invalid();
        var source = lines(workspace, path, List.of(line), List.of(reason));
        if (line > source.size() || source.get(line - 1).isBlank()) throw new SourceReadiness.UnusableCitation();
        return bounded(Map.of("topic", phase, "revision", target.revision(), "findings", List.of(),
                "paths", List.of(path), "focus", List.of(1), "verification", fields));
    }

    private static String bounded(Map<String,Object> observation) {
        String result = json(observation);
        if (result.length() > MAX_OBSERVATION) throw invalid();
        return result;
    }

    static String verificationPath(Map<String,Object> fields) {
        // The journey proof must be able to retain the citation exactly, without trimming or truncation.
        String path = text(fields, "path", PROOF_PATH_LIMIT);
        if (!path.equals(path.strip())) throw invalid();
        parts(path);
        return path;
    }

    private static String[] parts(String path) {
        // Never normalize away traversal or follow a link, even one pointing back into the export.
        if (path.contains("\\") || path.contains(":") || path.chars().anyMatch(Character::isISOControl)) throw invalid();
        var parts = path.split("/", -1);
        for (String part : parts) {
            String name = part.toLowerCase(Locale.ROOT);
            if (part.isEmpty() || part.equals(".") || part.equals("..") || METADATA.contains(name)
                    || name.startsWith(".env.") || RepositoryCheckout.sensitive(part)) throw invalid();
        }
        return parts;
    }

    private static List<String> lines(Path workspace, String path, List<Integer> cited, List<String> prose) throws IOException {
        Path file = workspace;
        for (String part : parts(path)) {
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
