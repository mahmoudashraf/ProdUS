package com.produs.review;

import java.io.IOException;
import java.nio.file.*;
import java.util.List;
import java.util.Map;

import static com.produs.review.ReviewJson.*;
import static java.nio.charset.StandardCharsets.UTF_8;
import static java.nio.file.LinkOption.NOFOLLOW_LINKS;

/** Release pins select methodology. Never load instructions from a checkout. */
record PhaseMethod(String phase, String name, String version, String digest) {
    static final List<PhaseMethod> ALL = List.of(
            new PhaseMethod("PERFORMANCE", "performance-review", "0.3.0",
                    "7cb5caa1bc8401a08914fd335bc535f73ac5c3789fbaed4de39e80df42f49df8"),
            new PhaseMethod("RELIABILITY", "reliability-review", "0.3.0",
                    "9fbf3d2d6edb7ba6f4ffa07b77a09484bee5febda6715f13561d76d87cd8cf61"));

    String pin() { return String.join(":", phase, name, version, digest); }
    static String canonical() {
        return "produs.skills.v1\n" + String.join("\n", ALL.stream().map(PhaseMethod::pin).toList()) + "\n";
    }
    static String check(String expected) {
        if (expected == null || expected.isBlank()) return null;
        if (!expected.equals(hash(canonical()))) throw denied();
        ALL.forEach(PhaseMethod::bytes);
        return expected;
    }
    static PhaseMethod select(String expected, String phase) {
        if (check(expected) == null || "OVERVIEW".equals(phase)) return null;
        return ALL.stream().filter(m -> m.phase.equals(phase)).findFirst().orElseThrow(ReviewJson::denied);
    }
    byte[] bytes() {
        try (var stream = PhaseMethod.class.getResourceAsStream("/review/methods/" + name + "/SKILL.md")) {
            if (stream == null) throw denied();
            byte[] data = stream.readNBytes(8193);
            if (data.length > 8192 || !hash(data).equals(digest)) throw denied();
            return data;
        } catch (IOException e) { throw denied(); }
    }
    Map<String,String> input(Path home) throws IOException {
        Path dir = home;
        for (String part : List.of(".agents", "skills", name)) {
            dir = dir.resolve(part);
            if (!Files.exists(dir, NOFOLLOW_LINKS)) Files.createDirectory(dir);
            if (!Files.isDirectory(dir, NOFOLLOW_LINKS)) throw denied();
        }
        var path = dir.resolve("SKILL.md");
        if (!Files.exists(path, NOFOLLOW_LINKS)) Files.write(path, bytes(), StandardOpenOption.CREATE_NEW);
        if (!Files.isRegularFile(path, NOFOLLOW_LINKS) || Files.size(path) > 8192
                || !hash(Files.readAllBytes(path)).equals(digest)) throw denied();
        return Map.of("type","skill","name",name,"path",path.toString());
    }
    String instructions() { return new String(bytes(), UTF_8); }
}
