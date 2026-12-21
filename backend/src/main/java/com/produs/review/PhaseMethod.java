package com.produs.review;

import java.io.IOException;
import java.nio.file.*;
import java.util.Comparator;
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
                    "9fbf3d2d6edb7ba6f4ffa07b77a09484bee5febda6715f13561d76d87cd8cf61"),
            new PhaseMethod("MAINTAINABILITY", "maintainability-review", "0.1.0",
                    "98331e3e62c3846b6159f8a927a17d944aee84d3b2d03f8b1077573e34175d58"),
            new PhaseMethod("DEVOPS", "devops-review", "0.1.0",
                    "c045ae390f5e017768cf14bdfe73441a6fb5320d9a52c3baff14a1e09a1cd37c"),
            new PhaseMethod("ARCHITECTURE", "architecture-review", "0.1.0",
                    "5d837fc53bb73535e7af3a83317ebefeb81cb6325b5d08a08fdc7240c830dd55"),
            new PhaseMethod("CONTROLS", "control-evidence", "0.1.0",
                    "c0a27ec213e6acdaeb39aa81406a7470beb6bc53ac17bb7ff971e808e66fb7b9"));
    private static final List<PhaseMethod> ORIGINAL = ALL.stream()
            .filter(method -> ReviewPlan.ORIGINAL.contains(method.phase)).toList();
    private static final String ORIGINAL_DIGEST = hash(canonical(ORIGINAL));
    private static final String FULL_DIGEST = hash(canonical());

    String pin() { return String.join(":", phase, name, version, digest); }
    static String canonical() {
        return canonical(ALL);
    }
    private static String canonical(List<PhaseMethod> methods) {
        return "produs.skills.v1\n" + String.join("\n", methods.stream()
                .sorted(Comparator.comparing(PhaseMethod::phase)).map(PhaseMethod::pin).toList()) + "\n";
    }
    private static List<PhaseMethod> release(String digest) {
        if (ORIGINAL_DIGEST.equals(digest)) return ORIGINAL;
        if (FULL_DIGEST.equals(digest)) return ALL;
        throw denied();
    }
    static List<String> areas(String digest) {
        return digest == null ? ReviewPlan.ORIGINAL : release(digest).stream().map(PhaseMethod::phase).toList();
    }
    static String check(String expected) {
        if (expected == null || expected.isBlank()) return null;
        release(expected).forEach(PhaseMethod::bytes);
        return expected;
    }
    static PhaseMethod select(String expected, String phase) {
        if (expected == null || expected.isBlank()) {
            if (!"OVERVIEW".equals(phase) && !ReviewPlan.ORIGINAL.contains(phase)) throw denied();
            return null;
        }
        var methods = release(expected);
        if ("OVERVIEW".equals(phase)) return null;
        return methods.stream().filter(m -> m.phase.equals(phase)).findFirst().orElseThrow(ReviewJson::denied);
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
