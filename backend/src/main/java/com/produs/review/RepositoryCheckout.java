package com.produs.review;

import org.springframework.util.FileSystemUtils;

import java.io.IOException;
import java.nio.ByteBuffer;
import java.nio.file.*;
import java.nio.file.attribute.PosixFilePermissions;
import java.util.*;
import java.util.concurrent.*;
import java.util.function.BooleanSupplier;
import java.util.regex.Pattern;

import static com.produs.review.ReviewJson.*;
import static java.nio.charset.StandardCharsets.UTF_8;
import static java.nio.file.LinkOption.NOFOLLOW_LINKS;

/** Never check out a working tree. Only Git, not the CLI or model, sees the bare clone. */
final class RepositoryCheckout {
    private static final Path GIT = Path.of("/usr/bin/git");
    private static final int MAX_BLOB = 512 * 1024;
    private static final Pattern ENTRY = Pattern.compile("100(?:644|755) blob ([a-f0-9]{40}) +([0-9]+)\\t"
            + "(([a-zA-Z0-9_@-][a-zA-Z0-9_.@-]*/)*[a-zA-Z0-9_@-][a-zA-Z0-9_.@-]*"
            + "\\.(?:java|kt|kts|tsx?|jsx?|mjs|cjs|py|go|rs|cs|rb|php|swift|sql|scala|vue|svelte|dart|c|cpp|h))");
    private static final Pattern SKIP = Pattern.compile("(?i)(^|/)(node_modules|vendor|dist|build|target|generated|"
            + "coverage|third_party|out|fixtures?|__snapshots__)/|secret|credential|passwd|password|private[_-]?key|"
            + "(^|/)(env|config|settings|tokens?)[.-]|\\.(min|bundle|generated)\\.");
    private static final Pattern SENSITIVE = Pattern.compile("(?i)private key-----|\\b(?:gh[pousr]_|github_pat_|"
            + "glpat-|sk-|AKIA|ASIA|xox[baprs]-)[a-z0-9_-]{12,}|[a-z]+://[^/\\s]+:[^/\\s]+@|"
            + "bearer\\s+\\S+|(?:password|passwd|api[_-]?key|token|secret|authorization)[\"']?\\s*[:=]|"
            + "[a-zA-Z0-9_+/=-]{48,}");
    record Blob(String path, String oid, int bytes) {}

    private final ReviewRepository target;
    private final Path root;
    private final Path token;
    private final Path fixture;
    private final PrivateGitHubAccess.Access access;

    RepositoryCheckout(ReviewRepository target, Path root, Path token, Path fixture) {
        this(target, root, token, fixture, null);
    }

    RepositoryCheckout(ReviewRepository target, Path root, Path token, Path fixture, PrivateGitHubAccess.Access access) {
        if ((access == null) != (target.privateRepositoryId() == null)
                || access != null && (fixture != null || token != null || !"GITHUB".equals(target.provider())
                || !target.name().equalsIgnoreCase(access.name) || target.privateRepositoryId() != access.repositoryId))
            throw denied();
        this.access = access;
        this.target = target;
        this.root = root;
        this.token = token;
        this.fixture = fixture;
        if (fixture != null && token != null) throw denied();
    }

    boolean ready() {
        return Files.isExecutable(GIT) && Files.isDirectory(root, NOFOLLOW_LINKS) && Files.isWritable(root)
                && (token == null || token.isAbsolute() && Files.isRegularFile(token, NOFOLLOW_LINKS) && Files.isReadable(token));
    }

    private Path directory(UUID job) {
        return root.resolve("repo-" + job);
    }

    List<Blob> open(UUID job, boolean first, BooleanSupplier active) throws IOException {
        Path directory = directory(job);
        if (!ready() || !active.getAsBoolean()) throw denied();
        if (first) {
            Files.createDirectory(directory, PosixFilePermissions.asFileAttribute(PosixFilePermissions.fromString("rwx------")));
            git(directory, active, 1024, "clone", "--bare", "--no-local", "--template=", "--no-tags",
                    "--depth=1", "--single-branch", "--branch", target.branch(), "--",
                    fixture == null ? target.remote() : fixture.toUri().toString(), ".");
        }
        if (!Files.isDirectory(directory, NOFOLLOW_LINKS)) throw denied();
        String head = new String(git(directory, active, 64, "rev-parse", "--verify", "HEAD^{commit}"), UTF_8).strip();
        if (!target.revision().equals(head)) throw denied();
        var tree = git(directory, active, 8 * 1024 * 1024, "ls-tree", "-rlz", target.revision());
        var blobs = new ArrayList<Blob>();
        for (String row : new String(tree, UTF_8).split("\0")) {
            if (row.length() > 270) continue;
            var match = ENTRY.matcher(row);
            if (!match.matches() || match.group(3).length() > 200 || SKIP.matcher(match.group(3)).find()) continue;
            long size = Long.parseLong(match.group(2));
            if (size > 0 && size <= MAX_BLOB) blobs.add(new Blob(match.group(3), match.group(1), (int)size));
        }
        if (blobs.isEmpty()) throw invalid();
        return List.copyOf(blobs);
    }

    List<String> lines(UUID job, Blob blob, BooleanSupplier active) throws IOException {
        byte[] bytes = git(directory(job), active, blob.bytes(), "cat-file", "blob", blob.oid());
        if (bytes.length != blob.bytes()) throw invalid();
        String body = UTF_8.newDecoder().decode(ByteBuffer.wrap(bytes)).toString();
        if (body.contains("PRIVATE KEY-----") || body.indexOf('\0') >= 0
                || body.startsWith("version https://git-lfs.github.com/spec/")) return List.of();
        return body.lines().map(line -> line.length() > 500 || sensitive(line)
                || line.chars().anyMatch(c -> c != '\t' && Character.isISOControl(c)) ? "" : line).toList();
    }

    static boolean sensitive(String text) {
        return SENSITIVE.matcher(text).find();
    }

    private byte[] git(Path cwd, BooleanSupplier active, int limit, String... args) throws IOException {
        if (!active.getAsBoolean()) throw denied();
        boolean clone = args[0].equals("clone");
        var command = new ArrayList<>(List.of(GIT.toString(), "-c", "http.followRedirects=false",
                "-c", "core.hooksPath=/dev/null", "-c", "fetch.fsckObjects=true"));
        command.addAll(List.of(args));
        var builder = new ProcessBuilder(command).directory(cwd.toFile()).redirectError(ProcessBuilder.Redirect.DISCARD);
        var env = builder.environment();
        env.clear();
        env.putAll(Map.of("PATH","/usr/bin:/bin", "HOME","/nonexistent", "GIT_CONFIG_NOSYSTEM","1",
                "GIT_CONFIG_GLOBAL","/dev/null", "GIT_TERMINAL_PROMPT","0", "GIT_NO_REPLACE_OBJECTS","1",
                "GIT_ALLOW_PROTOCOL",fixture == null ? "https" : "file"));
        if (clone && fixture == null && "true".equals(System.getenv("PRODUS_GITHUB_EGRESS_ONLY"))) {
            if (token != null || !"GITHUB".equals(target.provider())) throw denied();
            env.put("https_proxy", "http://github-egress:3144");
        }
        if (clone && (token != null || access != null)) {
            if (token != null && Files.size(token) > 1024) throw denied();
            var secret = access == null ? Files.readString(token).strip() : access.token;
            if (!secret.matches("[a-zA-Z0-9_.-]{8,2048}")) throw denied();
            String user = "GITHUB".equals(target.provider()) ? "x-access-token" : "oauth2";
            env.put("GIT_CONFIG_COUNT","1");
            env.put("GIT_CONFIG_KEY_0","http." + target.remote() + ".extraHeader");
            env.put("GIT_CONFIG_VALUE_0","Authorization: Basic "
                    + Base64.getEncoder().encodeToString((user + ":" + secret).getBytes(UTF_8)));
        }
        var process = builder.start();
        try (var stdout = process.getInputStream()) {
            process.getOutputStream().close();
            var read = new FutureTask<>(() -> stdout.readNBytes(limit + 1));
            Thread.startVirtualThread(read);
            long until = System.nanoTime() + TimeUnit.SECONDS.toNanos(clone ? 20 : 4);
            while (!process.waitFor(250, TimeUnit.MILLISECONDS)) {
                if (System.nanoTime() >= until || !active.getAsBoolean()) throw denied();
                if (read.isDone() && read.get().length > limit) throw invalid();
            }
            var bytes = read.get(1, TimeUnit.SECONDS);
            if (process.exitValue() != 0 || bytes.length > limit) throw invalid();
            return bytes;
        } catch (InterruptedException interrupted) {
            Thread.currentThread().interrupt();
            throw denied();
        } catch (ExecutionException | TimeoutException failure) {
            throw invalid();
        } finally {
            process.descendants().forEach(ProcessHandle::destroyForcibly);
            process.destroyForcibly();
        }
    }

    void remove(UUID job) throws IOException {
        FileSystemUtils.deleteRecursively(directory(job));
        FileSystemUtils.deleteRecursively(root.resolve(job.toString()));
    }

    // A job may be cancelled or the worker restarted while waiting for the next steering receipt.
    void reap() throws IOException {
        long cutoff = System.currentTimeMillis() - TimeUnit.HOURS.toMillis(1);
        try (var dirs = Files.newDirectoryStream(root, "repo-*")) {
            for (Path dir : dirs) {
                if (dir.getFileName().toString().matches("repo-[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}")
                        && Files.isDirectory(dir, NOFOLLOW_LINKS)
                        && Files.getLastModifiedTime(dir, NOFOLLOW_LINKS).toMillis() < cutoff)
                    remove(UUID.fromString(dir.getFileName().toString().substring(5)));
            }
        }
    }
}
