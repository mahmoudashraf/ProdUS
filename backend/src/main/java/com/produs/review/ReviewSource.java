package com.produs.review;

import java.io.IOException;
import java.nio.ByteBuffer;
import java.nio.file.*;
import java.util.*;

import static com.produs.review.ReviewJson.*;
import static java.nio.charset.StandardCharsets.UTF_8;

/** The API needs only manifest.json. Only the private worker mounts the content-addressed blobs. */
record ReviewSource(String provider, String repository, String revision, List<Entry> files, UUID repositoryId) {
    record Entry(UUID id, String path, String digest) {}
    static final int MAX_BYTES = 32768;

    private static byte[] read(Path file, int max) throws IOException {
        if (!Files.isRegularFile(file, LinkOption.NOFOLLOW_LINKS)) throw denied();
        try (var stream = Files.newInputStream(file, LinkOption.NOFOLLOW_LINKS)) {
            byte[] bytes = stream.readNBytes(max + 1);
            if (bytes.length == 0 || bytes.length > max) throw invalid();
            return bytes;
        }
    }

    static ReviewSource manifest(Path root, String digest) {
        try {
            byte[] bytes = read(root.resolve("manifest.json"), MAX_BODY);
            if (!hash(bytes).equals(digest)) throw denied();
            var manifest = object(bytes);
            String provider = id(manifest, "provider");
            String repo = text(manifest, "repository", 500);
            String revision = id(manifest, "revision");
            if (!Set.of("GITHUB","GITLAB").contains(provider) || !revision.matches("[a-f0-9]{40}")
                    || !repo.matches("[a-zA-Z0-9_.-]+(/[a-zA-Z0-9_.-]+)+")
                    || !(manifest.get("files") instanceof List<?> files) || files.isEmpty()
                    || files.size() > 8 || manifest.size() != 4) throw invalid();
            Set<String> paths = new HashSet<>();
            List<Entry> entries = new ArrayList<>();
            for (Object item : files) {
                var entry = object(json(item));
                String path = text(entry, "path", 200);
                String sha = id(entry, "digest");
                if (entry.size() != 2 || !sha.matches("[a-f0-9]{64}") || !paths.add(path)
                        || !path.matches("([a-zA-Z0-9_@-][a-zA-Z0-9_.@-]*/)*[a-zA-Z0-9_@-][a-zA-Z0-9_.@-]*"
                        + "\\.(java|kt|tsx?|jsx?|py|go|rs|cs|rb|php|swift|sql)")
                        || path.matches("(?i)(.*/)?(node_modules|vendor|dist|build|target|generated)/.*")) throw invalid();
                entries.add(new Entry(UUID.nameUUIDFromBytes((digest + ":" + path).getBytes(UTF_8)), path, sha));
            }
            return new ReviewSource(provider, repo, revision, List.copyOf(entries), null);
        } catch (IOException e) {
            throw denied();
        }
    }

    Map<UUID, String> contents(Path root) throws IOException {
        Map<UUID,String> contents = new LinkedHashMap<>();
        int remaining = MAX_BYTES;
        for (var entry : files) {
            byte[] bytes = read(root.resolve(entry.digest()), remaining);
            remaining -= bytes.length;
            if (!hash(bytes).equals(entry.digest())) throw denied();
            var source = UTF_8.newDecoder().decode(ByteBuffer.wrap(bytes)).toString();
            if (source.isBlank() || source.matches("(?s).*[\\x00-\\x08\\x0b\\x0c\\x0e-\\x1f].*")
                    || source.contains("PRIVATE KEY-----") || source.matches("(?s).*(sk-proj-|ghp_|AKIA)[a-zA-Z0-9_-]{12,}.*"))
                throw invalid();
            contents.put(entry.id(), source);
        }
        return contents;
    }
}
