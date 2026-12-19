package com.produs.review;

import java.io.IOException;
import java.util.*;
import java.util.function.BooleanSupplier;

import static com.produs.review.ReviewJson.*;
import static com.produs.review.ReviewRepository.*;
import static java.nio.charset.StandardCharsets.UTF_8;

/** Per-turn index and sparse line map. A citation cannot address an unread or redacted line. */
final class RepositoryExplorer {
    private final RepositoryCheckout checkout;
    private final UUID job;
    private final BooleanSupplier active;
    private final List<RepositoryCheckout.Blob> tree;
    private final List<List<Integer>> pages = new ArrayList<>();
    private final Map<Integer, List<String>> seen = new LinkedHashMap<>();
    private final List<Map<String,Object>> windows = new ArrayList<>();
    private int remaining = CODE_BYTES;
    private int attempts;

    RepositoryExplorer(RepositoryCheckout checkout, UUID job, BooleanSupplier active,
                       List<RepositoryCheckout.Blob> tree) {
        this.checkout = checkout;
        this.job = job;
        this.active = active;
        this.tree = tree;
        int size = 0;
        for (int i = 0; i < tree.size(); i++) {
            int length = tree.get(i).path().length() + 24;
            if (size == 0 || size + length > INDEX_BYTES) {
                pages.add(new ArrayList<>());
                size = 0;
            }
            pages.getLast().add(i + 1);
            size += length;
        }
    }

    int pageCount() { return pages.size(); }

    Map<String,Object> readSchema(int page, boolean followUp) {
        if (page < 1 || page > pages.size()) throw denied();
        var ids = pages.get(page - 1);
        var fields = Map.of("id", Map.of("type","integer","minimum",ids.getFirst(),"maximum",ids.getLast()),
                "start",Map.of("type","integer","minimum",1));
        // The index is paged, but IDs remain global. Avoid empty turns even after an empty first range.
        return Map.of("type","array","minItems",followUp && !seen.isEmpty() ? 0 : 1,"maxItems",READS/2,
                "items",Map.of("type","object","additionalProperties",false,"required",List.of("id","start"),
                        "properties",fields));
    }

    String catalog() {
        var catalog = new StringBuilder();
        for (int i = 0; i < pages.size(); i++) {
            var range = pages.get(i);
            catalog.append(i+1).append(": ").append(tree.get(range.getFirst()-1).path())
                    .append(" ... ").append(tree.get(range.getLast()-1).path()).append('\n');
        }
        if (catalog.length() > INDEX_BYTES) throw invalid();
        return catalog.toString();
    }

    String index(int page) {
        if (page > pages.size() || page < 1) throw denied();
        var index = new StringBuilder();
        for (int id : pages.get(page-1)) {
            var blob = tree.get(id-1);
            index.append(id).append(" ").append(blob.path()).append(" ").append(blob.bytes()).append('\n');
        }
        return index.toString();
    }

    void read(int page, String decision, boolean followUp) throws IOException {
        var data = object(decision);
        if (data.size() != 1 || !(data.get("reads") instanceof List<?> reads)
                || reads.size() > READS/2 || reads.isEmpty() && !followUp) throw invalid();
        for (Object item : reads) {
            var request = object(json(item));
            int id = positive(request, "id");
            int start = positive(request, "start");
            if (request.size() != 2 || !pages.get(page-1).contains(id) || ++attempts > READS) throw denied();
            var blob = tree.get(id-1);
            var source = checkout.lines(job, blob, active);
            if (start > source.size()) continue;
            var prior = seen.get(id);
            var lines = prior == null ? new ArrayList<>(Collections.nCopies(source.size(), "")) : prior;
            var snippet = new StringBuilder();
            int allowance = Math.min(remaining, CODE_BYTES / READS);
            for (int i = start - 1; i < Math.min(source.size(), start - 1 + WINDOW); i++) {
                String line = source.get(i);
                if (line.isBlank() || !lines.get(i).isEmpty()) continue;
                String numbered = (i+1) + ": " + line + "\n";
                int bytes = numbered.getBytes(UTF_8).length;
                if (bytes > allowance) break;
                snippet.append(numbered);
                remaining -= bytes;
                allowance -= bytes;
                lines.set(i, line);
            }
            if (snippet.isEmpty()) continue;
            seen.put(id, lines);
            windows.add(Map.of("file", new ArrayList<>(seen.keySet()).indexOf(id)+1, "id",id,
                    "path", blob.path(), "totalLines",source.size(), "code",snippet.toString()));
        }
    }

    List<SourceReadiness.File> files() {
        List<SourceReadiness.File> files = new ArrayList<>();
        seen.forEach((id, lines) -> files.add(new SourceReadiness.File(files.size()+1, tree.get(id-1).path(), lines)));
        if (files.isEmpty()) throw invalid();
        return files;
    }

    Map<String,String> excerpts(String topic) {
        return Map.of("role","user","content",json(Map.of("topic",topic,"sources",windows)));
    }

    void validate(String finding) {
        if (RepositoryCheckout.sensitive(finding)) throw invalid();
        for (var lines : seen.values()) {
            for (String line : lines) {
                if (line.strip().length() >= 16 && finding.contains(line.strip())) throw invalid();
            }
        }
    }
}
