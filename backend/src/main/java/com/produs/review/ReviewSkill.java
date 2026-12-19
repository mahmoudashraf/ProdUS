package com.produs.review;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Map;

import static com.produs.review.ReviewJson.*;
import static java.nio.charset.StandardCharsets.UTF_8;
import static java.nio.file.LinkOption.NOFOLLOW_LINKS;
import static java.nio.file.StandardOpenOption.CREATE_NEW;

/** The job home never inherits user skills, repository instructions or install hooks. */
final class ReviewSkill {
    static final String NAME = "security-risk-review";
    private static final String GUIDE = "references/evidence-and-reporting.md";
    private static final Map<String,String> DIGESTS = Map.of(
            "SKILL.md", "3ca8a232c99b372c4f5094414586f9dd58e90387eee008eb5d9c11ee2038b02b",
            GUIDE, "7e6c338347f3248157eaa4805b80b7633b334a0af5fb11ba5ec7d2e0184bfd63",
            "LICENSE", "c71d239df91726fc519c6eb72d318ec65820627232b2f796219e87dcf35d0ab4",
            "NOTICE", "d772e5a6dc533d0e86f04041cec553841d5d7796b91b97272f3b63e04beddb7e");

    private ReviewSkill() {}

    static Path manifest(Path home) {
        return home.resolve(".agents/skills").resolve(NAME).resolve("SKILL.md");
    }

    static void prepare(Path home, boolean fresh) throws IOException {
        Path directory = manifest(home).getParent();
        if (fresh) Files.createDirectories(directory.resolve("references"));
        for (Path dir = directory.resolve("references"); !dir.equals(home); dir = dir.getParent())
            if (!Files.isDirectory(dir, NOFOLLOW_LINKS)) throw denied();
        for (String name : DIGESTS.keySet()) {
            Path path = directory.resolve(name);
            if (fresh) {
                try (var stream = ReviewSkill.class.getResourceAsStream("/review/" + NAME + "/" + name)) {
                    if (stream == null) throw denied();
                    Files.write(path, stream.readAllBytes(), CREATE_NEW);
                }
            }
            if (!Files.isRegularFile(path, NOFOLLOW_LINKS) || Files.size(path) > 16_384
                    || !hash(Files.readAllBytes(path)).equals(DIGESTS.get(name))) throw denied();
        }
    }

    static String instructions(Path home) throws IOException {
        prepare(home, false);
        String guide = Files.readString(manifest(home).resolveSibling(GUIDE), UTF_8);
        // Only the evidence calibration section applies to metadata-only reviews.
        return Files.readString(manifest(home), UTF_8) + "\n" + guide.substring(0, guide.indexOf("## Worked"));
    }
}
