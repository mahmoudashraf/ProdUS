package com.produs.review;

import java.io.IOException;
import java.nio.charset.CharacterCodingException;
import java.util.*;
import java.util.function.BooleanSupplier;

import static com.produs.review.ReviewJson.*;
import static com.produs.review.ReviewRepository.*;
import static java.nio.charset.StandardCharsets.UTF_8;

/** Per-turn snapshot and sparse line map. A citation cannot address an unread or redacted line. */
final class RepositoryExplorer {
    // Checkout paths are at most 200 ASCII characters. Even with line numbers, 16 hits fit in 4 KiB.
    private static final int MATCH_LIMIT = 16;
    private static final int SEARCH_FILES = 32;
    private static final int SEARCH_BYTES = 1024 * 1024;
    private final RepositoryCheckout checkout;
    private final UUID job;
    private final BooleanSupplier active;
    private final List<RepositoryCheckout.Blob> tree;
    private final Map<String, SourceReadiness.File> seen = new LinkedHashMap<>();
    private final Map<String, SourceReadiness.Citation> citations = new LinkedHashMap<>();
    private int remaining = CODE_BYTES;
    private int attempts;
    private volatile int windows;

    RepositoryExplorer(RepositoryCheckout checkout, UUID job, BooleanSupplier active,
                       List<RepositoryCheckout.Blob> tree) {
        this.checkout = checkout;
        this.job = job;
        this.active = active;
        this.tree = List.copyOf(tree);
    }

    static List<Map<String,Object>> tools() {
        return List.of(
                Map.of("name","repo_find", "description",
                        "Literal search. content=false: match eligible paths (empty query samples folders). "
                                + "content=true: search filtered source for a nonblank query; return paths and first matching line numbers.",
                        "inputSchema",Map.of("type","object", "additionalProperties",false,
                                "required",List.of("query","content"), "properties",Map.of(
                                        "query",Map.of("type","string","maxLength",200),
                                        "content",Map.of("type","boolean")))),
                Map.of("name","repo_read", "description",
                        "Read up to " + WINDOW + " lines from an exact snapshot path, starting at line 1 or later. "
                                + "Cite the returned file number and shown lines. " + READS + " reads per turn.",
                        "inputSchema",Map.of("type","object", "additionalProperties",false,
                                "required",List.of("path","startLine"), "properties",Map.of(
                                        "path",Map.of("type","string","minLength",1,"maxLength",200),
                                        "startLine",Map.of("type","integer","minimum",1)))));
    }

    boolean hasReads() { return !seen.isEmpty(); }

    int readsLeft() { return remaining > 0 ? READS - attempts : 0; }

    boolean canRead() { return readsLeft() > 0; }

    int deliveredWindows() { return windows; }

    Map<String,SourceReadiness.Citation> citations() { return Collections.unmodifiableMap(citations); }

    static boolean validArguments(String name, Map<String,Object> args) {
        if (args.size() != 2) return false;
        return switch (name) {
            case "repo_find" -> args.get("query") instanceof String query && query.length() <= 200
                    && args.get("content") instanceof Boolean content && (!content || !query.isBlank());
            case "repo_read" -> args.get("path") instanceof String path && !path.isBlank() && path.length() <= 200
                    && args.get("startLine") instanceof Integer start && start > 0;
            default -> false;
        };
    }

    synchronized String call(String name, Map<String,Object> arguments) throws IOException {
        if (!active.getAsBoolean()) throw denied();
        if (arguments == null) return json(Map.of("error","Expected an argument object."));
        if ("repo_find".equals(name)) {
            if (!validArguments(name,arguments))
                return json(Map.of("error","Use query (up to 200 characters) and content (boolean). "
                        + "Content search needs a nonblank query."));
            return find((String)arguments.get("query"), (Boolean)arguments.get("content"));
        }
        if (!"repo_read".equals(name)) return json(Map.of("error","Use repo_find or repo_read."));
        if (!validArguments(name,arguments))
            return json(Map.of("error","Use an exact path and a positive integer startLine."));
        if (!canRead()) return json(Map.of("error","Read limit reached for this turn."));
        // Only a blob from the pinned checkout may reach the reader, never a caller-supplied path or oid.
        for (var blob : tree) {
            if (blob.path().equals(arguments.get("path"))) return json(window(blob, (Integer)arguments.get("startLine")));
        }
        return json(Map.of("error","Unknown path. Use an exact path from repo_find."));
    }

    private List<RepositoryCheckout.Blob> sample() {
        if (tree.size() <= MATCH_LIMIT) return tree;
        var folders = new LinkedHashMap<String,RepositoryCheckout.Blob>();
        for (var blob : tree) {
            String path = blob.path();
            folders.putIfAbsent(path.substring(0, path.lastIndexOf('/') + 1), blob);
        }
        // Spread over distinct folders first, then fill any spare slots across the whole snapshot.
        var sample = new LinkedHashSet<RepositoryCheckout.Blob>();
        for (var pool : List.of(List.copyOf(folders.values()), tree)) {
            for (int i = 0; i < MATCH_LIMIT && sample.size() < MATCH_LIMIT; i++)
                sample.add(pool.get(i * (pool.size() - 1) / (MATCH_LIMIT - 1)));
        }
        return List.copyOf(sample);
    }

    private String find(String query, boolean content) throws IOException {
        var matches = new ArrayList<Map<String,Object>>();
        var candidates = query.isEmpty() ? sample() : tree;
        int scanned = 0, bytes = 0;
        boolean truncated = candidates.size() < tree.size();
        for (var blob : candidates) {
            if (matches.size() == MATCH_LIMIT
                    || content && (scanned == SEARCH_FILES || bytes + blob.bytes() > SEARCH_BYTES)) {
                truncated = true;
                break;
            }
            if (!content) {
                if (blob.path().contains(query)) matches.add(Map.of("path",blob.path()));
                continue;
            }
            scanned++;
            bytes += blob.bytes();
            var lines = filteredLines(blob);
            for (int i = 0; i < lines.size(); i++) {
                if (lines.get(i).contains(query)) {
                    matches.add(Map.of("path",blob.path(), "line",i + 1));
                    break;
                }
            }
        }
        if (!active.getAsBoolean()) throw denied();
        return json(Map.of("matches",matches, "truncated",truncated));
    }

    private List<String> filteredLines(RepositoryCheckout.Blob blob) throws IOException {
        try {
            return checkout.lines(job, blob, active);
        } catch (CharacterCodingException unreadable) {
            // A source extension does not guarantee UTF-8 text.
            return List.of();
        }
    }

    private Map<String,Object> window(RepositoryCheckout.Blob blob, int start) throws IOException {
        attempts++;
        var source = filteredLines(blob);
        if (!active.getAsBoolean()) throw denied();
        if (source.isEmpty()) return Map.of("error","No readable source. Choose another path.");
        if (start > source.size()) return Map.of("error","Start beyond end of file.", "totalLines",source.size());
        var file = seen.get(blob.path());
        if (file == null) file = new SourceReadiness.File(seen.size()+1, blob.path(),
                new ArrayList<>(Collections.nCopies(source.size(), "")));
        var snippet = new StringBuilder();
        int allowance = Math.min(remaining, CODE_BYTES / READS);
        int i = start - 1;
        for (; i < Math.min(source.size(), start - 1 + WINDOW); i++) {
            String line = source.get(i);
            if (line.isBlank() || !file.lines().get(i).isEmpty()) continue;
            String numbered = (i+1) + ": " + line + "\n";
            // Charge escaped UTF-8, excluding the two JSON string delimiters, before making a line citable.
            int bytes = json(numbered).getBytes(UTF_8).length - 2;
            if (bytes > allowance) break;
            snippet.append(numbered);
            remaining -= bytes;
            allowance -= bytes;
            file.lines().set(i, line);
            citations.put(file.number() + ":" + (i + 1), new SourceReadiness.Citation(file.number(), i + 1));
        }
        if (snippet.isEmpty()) return Map.of("error","No new readable lines here. Try another range or path.",
                "totalLines",source.size());
        seen.put(blob.path(), file);
        windows++;
        var result = new LinkedHashMap<String,Object>();
        result.put("file",file.number());
        result.put("path",blob.path());
        result.put("totalLines",source.size());
        result.put("code",snippet.toString());
        if (i < source.size()) result.put("nextLine",i + 1);
        return result;
    }

    List<SourceReadiness.File> files() {
        if (!hasReads()) throw invalid();
        return List.copyOf(seen.values());
    }

    boolean quotesSource(List<String> values) {
        for (var file : seen.values()) {
            for (String line : file.lines()) {
                String stripped = line.strip();
                if (stripped.length() >= 16 && values.stream().anyMatch(value -> value.contains(stripped))) return true;
            }
        }
        return false;
    }
}
