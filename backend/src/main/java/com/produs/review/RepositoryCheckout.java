package com.produs.review;

import org.springframework.util.FileSystemUtils;

import java.io.IOException;
import java.nio.ByteBuffer;
import java.nio.file.*;
import java.nio.file.attribute.BasicFileAttributes;
import java.nio.file.attribute.PosixFileAttributeView;
import java.nio.file.attribute.PosixFilePermission;
import java.nio.file.attribute.PosixFilePermissions;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.*;
import java.util.concurrent.*;
import java.util.function.BooleanSupplier;
import java.util.regex.Pattern;

import static com.produs.review.ReviewJson.*;
import static java.nio.charset.StandardCharsets.UTF_8;
import static java.nio.file.LinkOption.NOFOLLOW_LINKS;

/** The private bare clone and CLI home are both outside the read-only repository export. */
final class RepositoryCheckout {
    private static final Path GIT = Path.of("/usr/bin/git");
    private static final int MAX_TREE = 8 * 1024 * 1024;
    private static final Set<PosixFilePermission> PRIVATE = PosixFilePermissions.fromString("rwx------");
    private static final Set<PosixFilePermission> DIRECTORY = PosixFilePermissions.fromString("r-x------");
    private static final Set<PosixFilePermission> FILE = PosixFilePermissions.fromString("r--------");
    private static final Pattern TREE_ENTRY = Pattern.compile(
            "(040000 tree|160000 commit|(?:100644|100755|120000) blob) ([a-f0-9]{40})\\t(.+)", Pattern.DOTALL);
    private static final Pattern SENSITIVE = Pattern.compile("(?i)private key-----|\\b(?:gh[pousr]_|github_pat_|"
            + "glpat-|sk-|AKIA|ASIA|xox[baprs]-)[a-z0-9_-]{12,}|[a-z]+://[^/\\s]+:[^/\\s]+@|"
            + "bearer\\s+\\S+|(?:password|passwd|api[_-]?key|token|secret|authorization)[\"']?\\s*[:=]|"
            + "[a-zA-Z0-9_+/=-]{48,}");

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

    private Path export(UUID job) {
        return root.resolve("workspace-" + job);
    }

    private void cloneBare(Path directory, BooleanSupplier active) throws IOException {
        git(directory, active, 1024, "clone", "--bare", "--no-local", "--template=", "--no-tags",
                "--no-recurse-submodules", "--depth=1", "--single-branch", "--branch", target.branch(), "--",
                fixture == null ? target.remote() : fixture.toUri().toString(), ".");
    }

    private void verifyHead(Path directory, BooleanSupplier active) throws IOException {
        if (!Files.isDirectory(directory, NOFOLLOW_LINKS)) throw denied();
        String head = new String(git(directory, active, 64, "rev-parse", "--verify", "HEAD^{commit}"), UTF_8).strip();
        if (!target.revision().equals(head)) throw denied();
    }

    Path workspace(UUID job, boolean first, BooleanSupplier active) throws IOException {
        if (!ready() || !active.getAsBoolean()) throw denied();
        Path bare = directory(job), work = export(job);
        Path binding = bare.resolve("produs-workspace");
        if (first) {
            if (!Files.notExists(work, NOFOLLOW_LINKS) || !Files.notExists(bare, NOFOLLOW_LINKS)) throw denied();
            Files.createDirectory(bare, PosixFilePermissions.asFileAttribute(PRIVATE));
        }
        boolean created = false;
        try {
            if (first) {
                cloneBare(bare, active);
                // The remote and all clone-local configuration have no role in offline reads.
                Files.delete(bare.resolve("config"));
            } else {
                verifyBinding(job, binding);
            }
            if (!Files.notExists(bare.resolve("config"), NOFOLLOW_LINKS)) throw denied();
            verifyHead(bare, active);
            var entries = pinnedEntries(bare, active);
            if (first) {
                // info/attributes has precedence over tracked attributes, including nested ones.
                Path info = Files.createDirectories(bare.resolve("info"));
                Files.writeString(info.resolve("attributes"),
                        "* !filter !working-tree-encoding !eol -text -crlf -ident\n", StandardOpenOption.CREATE_NEW);
                git(bare, active, 0, "read-tree", target.revision());
                Files.createDirectory(work, PosixFilePermissions.asFileAttribute(PRIVATE));
                created = true;
                git(bare, active, 0, "--work-tree=" + work.toRealPath(), "checkout-index", "--all");
            }
            verifyExport(work, entries, first, active);
            if (first) {
                Files.writeString(binding, identity(job), StandardOpenOption.CREATE_NEW);
                Files.setPosixFilePermissions(binding, FILE);
            }
            if (!active.getAsBoolean()) throw denied();
            verifyBinding(job, binding);
            return work.toRealPath();
        } catch (IOException | RuntimeException failure) {
            if (created) deleteExport(work);
            if (first) FileSystemUtils.deleteRecursively(bare);
            throw failure;
        }
    }

    // The same commit can be approved for different repositories or jobs. Bind both directories
    // outside the export so a rename, copy, or swapped pair is not a valid resume.
    private String identity(UUID job) throws IOException {
        return hash(json(List.of(job, target.digest(), directoryKey(directory(job)), directoryKey(export(job)))));
    }

    private static String directoryKey(Path path) throws IOException {
        if (!Files.isDirectory(path, NOFOLLOW_LINKS)) throw denied();
        var key = Files.readAttributes(path, BasicFileAttributes.class, NOFOLLOW_LINKS).fileKey();
        if (key == null) throw denied();
        return key.toString();
    }

    private void verifyBinding(UUID job, Path binding) throws IOException {
        String expected = identity(job);
        if (!Files.isRegularFile(binding, NOFOLLOW_LINKS) || !Files.getPosixFilePermissions(binding, NOFOLLOW_LINKS).equals(FILE))
            throw denied();
        try (var in = Files.newInputStream(binding, NOFOLLOW_LINKS)) {
            if (!Arrays.equals(in.readNBytes(expected.length() + 1), expected.getBytes(UTF_8))) throw denied();
        }
    }

    private Map<String,String> pinnedEntries(Path bare, BooleanSupplier active) throws IOException {
        var tree = git(bare, active, MAX_TREE, "ls-tree", "-rtz", target.revision());
        String listing = UTF_8.newDecoder().decode(ByteBuffer.wrap(tree)).toString();
        var entries = new HashMap<String,String>();
        for (int start = 0; start < listing.length();) {
            int end = listing.indexOf('\0', start);
            if (end < 0) throw denied();
            var entry = TREE_ENTRY.matcher(listing.substring(start, end));
            if (!entry.matches()) throw denied();
            String path = entry.group(3);
            for (String part : path.split("/", -1)) {
                if (part.isEmpty() || part.equals(".") || part.equals("..") || part.equalsIgnoreCase(".git")) throw denied();
            }
            // Gitlinks are empty, uninitialized directories. Symlinks are exported as their raw blob.
            String oid = entry.group(1).endsWith(" blob") ? entry.group(2) : "";
            if (entries.put(path, oid) != null) throw denied();
            start = end + 1;
        }
        return entries;
    }

    // Compare raw Git blobs, not index timestamps or a filtered diff. Walk the actual tree
    // without following links so ignored additions and empty directories are checked too.
    private static void verifyExport(Path work, Map<String,String> entries, boolean first,
                                     BooleanSupplier active) throws IOException {
        MessageDigest digest;
        try {
            digest = MessageDigest.getInstance("SHA-1"); // Object format of ReviewRepository's 40-hex pin.
        } catch (NoSuchAlgorithmException unavailable) {
            throw new IllegalStateException(unavailable);
        }
        byte[] buffer = new byte[64 * 1024];
        long checked = System.nanoTime();
        try (var paths = Files.walk(work)) {
            var iterator = paths.iterator();
            while (iterator.hasNext()) {
                var path = iterator.next();
                String oid = path.equals(work) ? "" : entries.remove(work.relativize(path).toString());
                if (oid == null) throw denied();
                var view = Files.getFileAttributeView(path, PosixFileAttributeView.class, NOFOLLOW_LINKS);
                var attrs = view.readAttributes();
                if (oid.isEmpty()) {
                    if (!attrs.isDirectory()) throw denied();
                } else {
                    if (!attrs.isRegularFile() || !Integer.valueOf(1).equals(Files.getAttribute(path, "unix:nlink", NOFOLLOW_LINKS)))
                        throw denied();
                    digest.update(("blob " + attrs.size() + "\0").getBytes(UTF_8));
                    try (var in = Files.newInputStream(path, NOFOLLOW_LINKS)) {
                        for (int n; (n = in.read(buffer)) != -1;) {
                            digest.update(buffer, 0, n);
                            if (System.nanoTime() - checked >= TimeUnit.MILLISECONDS.toNanos(250)) {
                                if (!active.getAsBoolean()) throw denied();
                                checked = System.nanoTime();
                            }
                        }
                    }
                    if (!oid.equals(HexFormat.of().formatHex(digest.digest()))) throw denied();
                }
                Set<PosixFilePermission> mode = oid.isEmpty() ? DIRECTORY : FILE;
                if (first) view.setPermissions(mode);
                else if (!attrs.permissions().equals(mode)) throw denied();
            }
        }
        if (!entries.isEmpty()) throw denied();
    }

    static boolean sensitive(String text) {
        return SENSITIVE.matcher(text).find();
    }

    private byte[] git(Path cwd, BooleanSupplier active, int limit, String... args) throws IOException {
        if (!active.getAsBoolean()) throw denied();
        boolean clone = args[0].equals("clone");
        var command = new ArrayList<>(List.of(GIT.toString(), "-c", "http.followRedirects=false",
                "-c", "core.hooksPath=/dev/null", "-c", "fetch.fsckObjects=true",
                "-c", "core.attributesFile=/dev/null", "-c", "core.autocrlf=false",
                "-c", "core.symlinks=false", "-c", "core.fsmonitor=false",
                "-c", "core.protectHFS=true", "-c", "core.protectNTFS=true", "-c", "submodule.recurse=false"));
        if (!clone) command.add("--git-dir=.");
        command.addAll(List.of(args));
        var builder = new ProcessBuilder(command).directory(cwd.toFile()).redirectError(ProcessBuilder.Redirect.DISCARD);
        var env = builder.environment();
        env.clear();
        env.putAll(Map.of("PATH","/usr/bin:/bin", "HOME","/nonexistent", "GIT_CONFIG_NOSYSTEM","1",
                "GIT_CONFIG_GLOBAL","/dev/null", "GIT_TERMINAL_PROMPT","0", "GIT_NO_REPLACE_OBJECTS","1",
                "GIT_ATTR_NOSYSTEM","1", "GIT_ALLOW_PROTOCOL",clone ? (fixture == null ? "https" : "file") : ""));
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
            long until = System.nanoTime() + TimeUnit.SECONDS.toNanos(clone || args[0].startsWith("--work-tree=") ? 20 : 4);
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

    private static void deleteExport(Path work) throws IOException {
        if (Files.notExists(work, NOFOLLOW_LINKS)) return;
        Files.walkFileTree(work, new SimpleFileVisitor<>() {
            @Override public FileVisitResult preVisitDirectory(Path dir, BasicFileAttributes attrs) throws IOException {
                Files.getFileAttributeView(dir, PosixFileAttributeView.class, NOFOLLOW_LINKS).setPermissions(PRIVATE);
                return FileVisitResult.CONTINUE;
            }

            @Override public FileVisitResult visitFile(Path path, BasicFileAttributes attrs) throws IOException {
                Files.delete(path);
                return FileVisitResult.CONTINUE;
            }

            @Override public FileVisitResult postVisitDirectory(Path dir, IOException failure) throws IOException {
                if (failure != null) throw failure;
                Files.delete(dir);
                return FileVisitResult.CONTINUE;
            }
        });
    }

    void remove(UUID job) throws IOException {
        remove(root,job);
    }

    private static void remove(Path root, UUID job) throws IOException {
        deleteExport(root.resolve("workspace-" + job));
        FileSystemUtils.deleteRecursively(root.resolve(job.toString()));
        // Keep the directory used for discovery until the rest is gone.
        FileSystemUtils.deleteRecursively(root.resolve("repo-" + job));
    }

    static void reapTerminal(Path root, java.util.function.Predicate<UUID> settled) throws IOException {
        if (!Files.isDirectory(root,NOFOLLOW_LINKS)) throw denied();
        try (var dirs = Files.newDirectoryStream(root,"repo-*")) {
            for (Path dir : dirs) {
                String name=dir.getFileName().toString();
                if (!name.matches("repo-[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}")
                        || !Files.isDirectory(dir,NOFOLLOW_LINKS)) continue;
                UUID job=UUID.fromString(name.substring(5));
                if (settled.test(job)) remove(root,job);
            }
        }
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
