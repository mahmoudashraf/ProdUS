package com.produs.review;

import java.util.List;
import java.util.UUID;

import static com.produs.review.ReviewJson.*;
import static java.nio.charset.StandardCharsets.UTF_8;

/** Operator pin, independently checked against the owner's authorized connection on every turn. */
public record ReviewRepository(UUID sourceId, String provider, String name, String branch, String revision) {
    static final String POLICY = "repository-reliability-performance-v1";
    static final int READS = 4;
    static final int WINDOW = 60;
    static final int CODE_BYTES = 12000;
    static final int INDEX_BYTES = 10000;

    public ReviewRepository {
        if (sourceId == null || !("GITHUB".equals(provider) || "GITLAB".equals(provider))
                || name == null || name.length() > 250 || !name.matches("[A-Za-z0-9_-][A-Za-z0-9_.-]*(/[A-Za-z0-9_-][A-Za-z0-9_.-]*)+")
                || name.contains("..") || name.endsWith(".git") || "GITHUB".equals(provider) && name.split("/").length != 2
                || branch == null || branch.length() > 180 || !branch.matches("[A-Za-z0-9_][A-Za-z0-9_./-]*")
                || branch.contains("..") || branch.contains("//") || branch.contains("/.") || branch.endsWith("/")
                || branch.endsWith(".") || branch.endsWith(".lock")
                || revision == null || !revision.matches("[0-9a-f]{40}")) throw denied();
    }

    String remote() {
        return ("GITHUB".equals(provider) ? "https://github.com/" : "https://gitlab.com/") + name + ".git";
    }

    String digest() {
        return hash(json(List.of(POLICY, sourceId, provider, name, branch, revision, READS, WINDOW, CODE_BYTES, INDEX_BYTES)));
    }

    ReviewSource source() {
        return new ReviewSource(provider, name, revision, List.of(), UUID.nameUUIDFromBytes(digest().getBytes(UTF_8)));
    }
}
