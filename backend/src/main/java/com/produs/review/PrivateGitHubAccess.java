package com.produs.review;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Instant;
import java.util.*;

import static com.produs.review.ReviewJson.*;
import static java.nio.file.LinkOption.NOFOLLOW_LINKS;

/** A trusted GitHub App issuer supplies short-lived, single-repository grants outside the database.
 * Neither browser input nor an installation ID from a scanner callback can select credentials. */
final class PrivateGitHubAccess {
    private final Path root;
    private final UUID owner;
    private final UUID product;

    PrivateGitHubAccess(Path root, UUID owner, UUID product) {
        this.root = root;
        this.owner = Objects.requireNonNull(owner);
        this.product = Objects.requireNonNull(product);
    }

    static final class Access {
        final String name;
        final long repositoryId;
        final String token;

        private Access(String name, long repositoryId, String token) {
            this.name = name;
            this.repositoryId = repositoryId;
            this.token = token;
        }
    }

    List<String> names() {
        if (root == null || !root.isAbsolute() || !Files.isDirectory(root, NOFOLLOW_LINKS)) return List.of();
        try (var files = Files.newDirectoryStream(root, "*.json")) {
            var names = new TreeSet<String>(String.CASE_INSENSITIVE_ORDER);
            for (Path path : files) {
                try {
                    var grant = read(path);
                    if (grant != null) names.add(grant.name);
                } catch (IOException | RuntimeException ignored) {
                    // Expired, partially rotated or invalid grants never enable private access.
                }
            }
            return List.copyOf(names);
        } catch (IOException ignored) {
            return List.of();
        }
    }

    Access require(String name, Long repositoryId) {
        if (root == null || !root.isAbsolute() || !Files.isDirectory(root, NOFOLLOW_LINKS)) throw denied();
        try {
            var grant = read(root.resolve(filename(name)));
            if (grant != null && grant.name.equalsIgnoreCase(name)
                    && (repositoryId == null || repositoryId == grant.repositoryId)) return grant;
        } catch (IOException | RuntimeException ignored) {
            // No fallback to another owner, a personal key, or a public clone.
        }
        throw denied();
    }

    String filename(String name) {
        return hash(owner + ":" + product + ":" + name.toLowerCase(Locale.ROOT)) + ".json";
    }

    private Access read(Path file) throws IOException {
        if (!Files.isRegularFile(file, NOFOLLOW_LINKS)) return null;
        byte[] bytes;
        try (var in = Files.newInputStream(file, NOFOLLOW_LINKS)) {
            bytes = in.readNBytes(8193);
        }
        if (bytes.length > 8192) return null;
        var data = object(bytes);
        if (!owner.toString().equals(data.get("owner")) || !product.toString().equals(data.get("product"))) return null;
        var name = new ConnectedGitHub.Target(text(data, "repository", 250), null).name();
        var id = Long.parseLong(text(data, "repositoryId", 20));
        var expires = Instant.parse(text(data, "expiresAt", 40));
        var now = Instant.now();
        var token = text(data, "token", 2048);
        if (id < 1 || !filename(name).equals(file.getFileName().toString())
                || !expires.isAfter(now.plusSeconds(30)) || expires.isAfter(now.plusSeconds(3660))
                || !token.matches("ghs_[A-Za-z0-9_.-]{16,2044}")) return null;
        return new Access(name, id, token);
    }
}
