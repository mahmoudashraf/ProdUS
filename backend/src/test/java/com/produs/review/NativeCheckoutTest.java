package com.produs.review;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.attribute.FileTime;
import java.nio.file.attribute.PosixFilePermissions;
import java.time.Instant;
import java.util.*;
import java.util.function.BooleanSupplier;

import static java.nio.charset.StandardCharsets.UTF_8;
import static java.nio.file.LinkOption.NOFOLLOW_LINKS;
import static org.assertj.core.api.Assertions.*;

class NativeCheckoutTest {
    @TempDir Path root;
    private final UUID job = UUID.randomUUID();
    private final UUID other = UUID.randomUUID();
    private final BooleanSupplier active = () -> true;
    private RepositoryFixture fixture;
    private ReviewRepository pin;
    private RepositoryCheckout checkout;

    @BeforeEach
    void prepare() throws Exception {
        fixture = RepositoryFixture.create(root, "orders");
        pin = fixture.target(UUID.randomUUID());
        checkout = reader(pin);
    }

    private RepositoryCheckout reader(ReviewRepository target) {
        return new RepositoryCheckout(target, root, null, fixture.path());
    }

    @AfterEach
    void clean() throws IOException {
        if (checkout != null) {
            checkout.remove(job);
            checkout.remove(other);
        }
    }

    @Test
    void exportsAllTrackedBytesWithoutGitMetadataFiltersOrExecutablePermissions() throws Exception {
        var origin = fixture.path();
        var docs = Files.createDirectories(origin.resolve("docs/user guides"));
        String path = "docs/user guides/[first steps].md";
        Files.writeString(origin.resolve(path), "$Id$\nRead me\n");
        Files.createFile(docs.resolve("empty"));
        byte[] bytes = new byte[512 * 1024 + 1];
        bytes[10] = (byte) 0xff;
        Files.write(docs.resolve("image.bin"), bytes);
        Files.writeString(origin.resolve("package.json"), "{}");
        Files.writeString(origin.resolve("run"), "#!/bin/sh\nexit 1\n");
        Files.writeString(origin.resolve(".gitmodules"), "[submodule \"lib\"]\n\tpath = deps/lib\n\turl = ../missing\n");
        git("add", ".");
        git("update-index", "--chmod=+x", "run");
        git("update-index", "--add", "--cacheinfo", "160000," + fixture.revision() + ",deps/lib");
        Files.writeString(docs.resolve(".gitattributes"), "*.md ident text eol=crlf filter=external\n");
        git("add", "docs/user guides/.gitattributes");
        commitFixture();
        Files.writeString(origin.resolve("untracked"), "not part of the approval");

        Path work = checkout.workspace(job, true, active);
        assertThat(work).isEqualTo(work.toRealPath());
        assertThat(work.startsWith(root.resolve("repo-" + job).toRealPath())).isFalse();
        assertThat(work.resolve(".git")).doesNotExist();
        assertThat(work.resolve("deps/lib")).isEmptyDirectory();
        assertThat(Files.readString(work.resolve(path))).isEqualTo("$Id$\nRead me\n");
        assertThat(Files.readAllBytes(work.resolve("docs/user guides/image.bin"))).isEqualTo(bytes);
        assertThat(Files.size(work.resolve("docs/user guides/empty"))).isZero();
        assertThat(Files.readString(work.resolve(".env"))).isEqualTo("never-send-env");
        try (var files = Files.walk(work)) {
            var names = new ArrayList<String>();
            for (var file : files.toList()) {
                boolean directory = Files.isDirectory(file, NOFOLLOW_LINKS);
                assertThat(PosixFilePermissions.toString(Files.getPosixFilePermissions(file, NOFOLLOW_LINKS)))
                        .isEqualTo(directory ? "r-x------" : "r--------");
                if (!directory) names.add(work.relativize(file).toString());
            }
            assertThat(names).containsExactlyInAnyOrder("README.md", ".env", "other.ts", "credentials.ts",
                    "vendor/example.ts", "a.ts", "b.ts", "c.ts", "package.json", "run", ".gitmodules",
                    path, "docs/user guides/.gitattributes", "docs/user guides/empty", "docs/user guides/image.bin");
        }
        assertThat(reader(pin).workspace(job, false, active)).isEqualTo(work);
    }

    @Test
    void exportsLinksAsInertBytesAndRejectsAnInjectedLinkWithoutFollowingItOnCleanup() throws Exception {
        Path outside = Files.writeString(root.resolve("outside"), "private");
        Files.createSymbolicLink(fixture.path().resolve("escape"), outside);
        Files.createSymbolicLink(fixture.path().resolve("vendor/up"), Path.of("../../outside"));
        git("add", ".");
        commitFixture();
        Path work = checkout.workspace(job, true, active);
        for (String name : List.of("other.ts", "escape", "vendor/up")) {
            assertThat(Files.isRegularFile(work.resolve(name), NOFOLLOW_LINKS)).isTrue();
            assertThat(Files.readString(work.resolve(name))).isEqualTo(Files.readSymbolicLink(fixture.path().resolve(name)).toString());
        }
        chmod(work, "rwx------");
        Files.delete(work.resolve("escape"));
        Files.createSymbolicLink(work.resolve("escape"), outside);
        chmod(work, "r-x------");
        assertThatThrownBy(() -> checkout.workspace(job, false, active)).hasMessageContaining("403");
        checkout.remove(job);
        assertThat(Files.readString(outside)).isEqualTo("private");
    }

    @Test
    void rejectsAnotherSourceOrSwappedWorkspacesEvenAtTheSameCommit() throws Exception {
        Path first = checkout.workspace(job, true, active);
        Path second = checkout.workspace(other, true, active);
        assertThat(first).isNotEqualTo(second);
        var different = reader(fixture.target(UUID.randomUUID()));
        assertThatThrownBy(() -> different.workspace(job, false, active)).hasMessageContaining("403");
        assertThatThrownBy(() -> checkout.workspace(job, true, active)).hasMessageContaining("403");
        swap(first, second);
        assertThatThrownBy(() -> checkout.workspace(job, false, active)).hasMessageContaining("403");
        swap(root.resolve("repo-" + job), root.resolve("repo-" + other));
        assertThatThrownBy(() -> checkout.workspace(job, false, active)).hasMessageContaining("403");
        assertThatThrownBy(() -> checkout.workspace(other, false, active)).hasMessageContaining("403");
    }

    @Test
    void rejectsExtraMissingAndSameSizeModifiedDataEvenWithOriginalTimeAndMode() throws Exception {
        Path work = checkout.workspace(job, true, active);
        Path file = work.resolve("a.ts");
        var time = Files.getLastModifiedTime(file);
        chmod(work, "rwx------");
        var extra = Files.createDirectory(work.resolve(".git"));
        chmod(work, "r-x------");
        assertThatThrownBy(() -> checkout.workspace(job, false, active)).hasMessageContaining("403");
        chmod(work, "rwx------");
        Files.delete(extra);
        chmod(work, "r-x------");
        chmod(file, "rw-------");
        assertThatThrownBy(() -> checkout.workspace(job, false, active)).hasMessageContaining("403");
        Files.writeString(file, Files.readString(file).replace("unused", "edited"));
        Files.setLastModifiedTime(file, time);
        chmod(file, "r--------");
        assertThatThrownBy(() -> checkout.workspace(job, false, active)).hasMessageContaining("403");
        chmod(work, "rwx------");
        Files.delete(file);
        chmod(work, "r-x------");
        assertThatThrownBy(() -> checkout.workspace(job, false, active)).hasMessageContaining("403");
    }

    @Test
    void pinAndActiveGrantAreRequiredBeforeExportAndAgainBeforeHandoff() throws Exception {
        var moved = reader(new ReviewRepository(pin.sourceId(), pin.provider(), pin.name(), pin.branch(), "a".repeat(40)));
        assertThatThrownBy(() -> moved.workspace(job, true, active)).hasMessageContaining("403");
        assertThatThrownBy(() -> checkout.workspace(job, true, () -> false)).hasMessageContaining("403");
        assertThat(root.resolve("repo-" + job)).doesNotExist();
        Path work = root.resolve("workspace-" + job);
        assertThat(work).doesNotExist();
        assertThatThrownBy(() -> checkout.workspace(job, true, () -> Files.notExists(work.resolve("a.ts"))))
                .hasMessageContaining("403");
        assertThat(work).doesNotExist();
        checkout.workspace(job, true, active);
        assertThatThrownBy(() -> checkout.workspace(job, false, () -> false)).hasMessageContaining("403");
        Files.writeString(root.resolve("repo-" + job).resolve("HEAD"), "a".repeat(40) + "\n");
        assertThatThrownBy(() -> checkout.workspace(job, false, active));
    }

    @Test
    void reaperRemovesOnlyTheExpiredJobWithItsReadOnlyTreeAndCliHome() throws Exception {
        Path stale = checkout.workspace(job, true, active);
        Path fresh = checkout.workspace(other, true, active);
        Path home = Files.createDirectory(root.resolve(job.toString()));
        Path bare = root.resolve("repo-" + job);
        Files.setLastModifiedTime(bare, FileTime.from(Instant.now().minusSeconds(3700)));
        checkout.reap();
        assertThat(stale).doesNotExist();
        assertThat(bare).doesNotExist();
        assertThat(home).doesNotExist();
        assertThat(checkout.workspace(other, false, active)).isEqualTo(fresh);
    }

    private void swap(Path a, Path b) throws IOException {
        // macOS requires write permission on the directories being renamed.
        var modeA = Files.getPosixFilePermissions(a);
        var modeB = Files.getPosixFilePermissions(b);
        chmod(a, "rwx------");
        chmod(b, "rwx------");
        Path temp = Files.move(a, root.resolve("swap"));
        Files.move(b, a);
        Files.move(temp, b);
        Files.setPosixFilePermissions(a, modeB);
        Files.setPosixFilePermissions(b, modeA);
    }

    private static void chmod(Path path, String mode) throws IOException {
        Files.setPosixFilePermissions(path, PosixFilePermissions.fromString(mode));
    }

    private void commitFixture() throws Exception {
        git("commit", "-m", "Extend local fixture");
        pin = new ReviewRepository(pin.sourceId(), pin.provider(), pin.name(), pin.branch(), git("rev-parse", "HEAD"));
        checkout = reader(pin);
    }

    private String git(String... args) throws Exception {
        var command = new ArrayList<>(List.of("/usr/bin/git", "-c", "user.name=Test", "-c", "user.email=test@example.invalid",
                "-c", "core.hooksPath=/dev/null"));
        command.addAll(List.of(args));
        var builder = new ProcessBuilder(command).directory(fixture.path().toFile()).redirectError(ProcessBuilder.Redirect.DISCARD);
        builder.environment().clear();
        builder.environment().putAll(Map.of("PATH", "/usr/bin:/bin", "HOME", "/nonexistent",
                "GIT_CONFIG_NOSYSTEM", "1", "GIT_CONFIG_GLOBAL", "/dev/null", "GIT_ALLOW_PROTOCOL", "file"));
        var process = builder.start();
        var output = new String(process.getInputStream().readAllBytes(), UTF_8);
        assertThat(process.waitFor()).isZero();
        return output.strip();
    }
}
