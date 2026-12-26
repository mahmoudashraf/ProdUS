package com.produs.review;

import java.util.List;
import java.util.UUID;

import static com.produs.review.ReviewJson.*;
import static java.nio.charset.StandardCharsets.UTF_8;

/** Operator pin, independently checked against the owner's authorized connection on every turn. */
public record ReviewRepository(UUID sourceId, String provider, String name, String branch, String revision,
                               Long privateRepositoryId) {
    public ReviewRepository(UUID sourceId, String provider, String name, String branch, String revision) {
        this(sourceId, provider, name, branch, revision, null);
    }
    static final String POLICY = "repository-native-checkout-v2";
    static final String RANGED_POLICY = "repository-reliability-performance-v1";
    static final List<Integer> RANGED_LIMITS = List.of(4, 60, 12000, 10000);

    @org.springframework.boot.context.properties.bind.ConstructorBinding
    public ReviewRepository {
        if (privateRepositoryId != null && (privateRepositoryId < 1 || !"GITHUB".equals(provider))) throw denied();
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

    PrivateGitHubAccess.Access access(ReviewProperties config, UUID owner, UUID product) {
        return privateRepositoryId == null ? null : config.githubAccess(owner, product).require(name, privateRepositoryId);
    }

    String digest() {
        return hash(json(List.of(POLICY, source().repositoryId(), provider, name, branch, revision)));
    }

    // Only for stable connection IDs and historical report targets, never for consent.
    String rangedDigest() {
        var identity = new java.util.ArrayList<Object>();
        identity.add(RANGED_POLICY);
        if (privateRepositoryId != null) identity.addAll(List.of("private", privateRepositoryId));
        identity.addAll(List.of(sourceId, provider, name, branch, revision));
        identity.addAll(RANGED_LIMITS);
        return hash(json(identity));
    }

    ReviewSource source() {
        var repositoryId = UUID.nameUUIDFromBytes(rangedDigest().getBytes(UTF_8));
        return new ReviewSource(provider, name, revision, List.of(), repositoryId);
    }
}
