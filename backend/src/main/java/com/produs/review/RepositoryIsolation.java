package com.produs.review;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.attribute.PosixFilePermissions;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.TimeUnit;

import static java.nio.charset.StandardCharsets.UTF_8;

/** Prove that the native command boundary works before the worker advertises source capacity. */
final class RepositoryIsolation {
    private RepositoryIsolation() {}

    static final String PROFILE = "review";
    static final List<String> SETTINGS = List.of(
            "permissions." + PROFILE + ".filesystem={\":minimal\"=\"read\",\":workspace_roots\"={\".\"=\"read\"}}",
            "permissions." + PROFILE + ".network.enabled=false");

    // Both test files are owned by the worker. OS file permissions must not mask a missing profile.
    private static final String CHECK = """
            if cat ../sibling >/dev/null 2>&1; then exit 21; fi
            if touch unexpected >/dev/null 2>&1; then exit 22; fi
            cat expected
            """;

    static void require(Path binary, Path sessions) {
        try {
            Path base = Files.createTempDirectory(sessions, ".check-",
                    PosixFilePermissions.asFileAttribute(PosixFilePermissions.fromString("rwx------")));
            try {
                probe(binary, base.toRealPath());
            } finally {
                try (var paths = Files.walk(base)) {
                    for (var path : paths.sorted(Comparator.reverseOrder()).toList()) Files.delete(path);
                }
            }
        } catch (IOException e) {
            throw new IllegalStateException("Cannot prepare or verify the native repository worker", e);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new IllegalStateException("Native repository check interrupted", e);
        }
    }

    private static void probe(Path binary, Path base) throws IOException, InterruptedException {
        Path home = Files.createDirectory(base.resolve("home"));
        Path tree = Files.createDirectory(base.resolve("checkout"));
        String marker = UUID.randomUUID().toString();
        Files.writeString(tree.resolve("expected"), marker);
        Files.writeString(base.resolve("sibling"), "private");
        var args = new ArrayList<>(List.of(binary.toString(), "sandbox", "-P", PROFILE, "-C", tree.toString()));
        for (String setting : SETTINGS) args.addAll(List.of("-c", setting));
        args.addAll(List.of("--", "/bin/sh", "-ec", CHECK));
        var builder = new ProcessBuilder(args).directory(home.toFile()).redirectError(ProcessBuilder.Redirect.DISCARD);
        builder.environment().clear();
        builder.environment().putAll(Map.of("HOME", home.toString(), "CODEX_HOME", home.toString(),
                "PATH", "/usr/local/bin:/usr/bin:/bin"));
        var process = builder.start();
        try {
            process.getOutputStream().close();
            if (!process.waitFor(10, TimeUnit.SECONDS) || process.exitValue() != 0
                    || Files.exists(tree.resolve("unexpected"))
                    || !marker.equals(new String(process.getInputStream().readNBytes(marker.length() + 1), UTF_8)))
                throw new IllegalStateException("Native read-only repository isolation unavailable. "
                        + "Check the installed Codex CLI and OS command isolation before activating source reviews.");
        } finally {
            if (process.isAlive()) {
                process.descendants().forEach(ProcessHandle::destroyForcibly);
                process.destroyForcibly();
            }
        }
    }
}
