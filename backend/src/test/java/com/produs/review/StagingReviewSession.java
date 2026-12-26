package com.produs.review;

import java.io.EOFException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.FutureTask;
import java.util.concurrent.TimeUnit;
import java.util.function.BooleanSupplier;

import static com.produs.review.ReviewJson.*;
import static java.nio.charset.StandardCharsets.UTF_8;
import static org.assertj.core.api.Assertions.assertThat;

/** One operator-owned JSON-lines session. No local checkout, CLI invocation or provider credentials. */
final class StagingReviewSession implements AutoCloseable {
    private final Process process;
    private final CodexSession connectedSession;

    StagingReviewSession(Path directory) throws Exception {
        var path = Path.of(System.getenv("PRODUS_STAGING_SESSION"));
        assertThat(path).isAbsolute().isRegularFile();
        var executable = path.toRealPath();
        assertThat(Files.isExecutable(executable)).as("executable operator").isTrue();
        var root = Path.of("").toRealPath();
        while (root != null && !Files.exists(root.resolve(".git"))) root = root.getParent();
        assertThat(root).as("worktree root").isNotNull();
        assertThat(executable.startsWith(root)).as("operator must be outside the worktree").isFalse();

        connectedSession = new CodexSession(executable, directory);
        var builder = new ProcessBuilder(executable.toString()).directory(directory.toFile())
                .redirectError(ProcessBuilder.Redirect.INHERIT);
        builder.environment().keySet().retainAll(List.of("PATH", "HOME", "LANG", "TMPDIR"));
        process = builder.start();
    }

    String hello() throws Exception {
        String revision = text(exchange(Map.of("op", "hello")), "revision", 40);
        assertThat(revision).matches("[0-9a-fA-F]{40}");
        return revision.toLowerCase(Locale.ROOT);
    }

    // PilotReviewWorker checks the executable and scratch directory before constructing the reviewer.
    CodexSession connectedSession() {
        return connectedSession;
    }

    boolean ready() {
        return process.isAlive();
    }

    String brief(String phase) throws Exception {
        return text(exchange(Map.of("op", "brief", "phase", phase)), "instruction", 2048);
    }

    CodexReadiness.Result review(CodexReadiness.Task task, UUID sourceId, BooleanSupplier active) throws Exception {
        assertThat(active.getAsBoolean()).as("active before dispatch").isTrue();
        // Serialize the record itself, including null first thread, prior turns, plan and method digest.
        var reply = exchange(Map.of("op", "review", "task", task, "sourceId", sourceId));
        assertThat(active.getAsBoolean()).as("active after staging turn").isTrue();
        return new CodexReadiness.Result(UUID.fromString(id(reply, "thread")), text(reply, "finding", 4096),
                positive(reply, "inputTokens"), positive(reply, "outputTokens"));
    }

    String summary(List<Map<String,Object>> events) throws Exception {
        return text(exchange(Map.of("op", "summary", "events", events)), "summary", 4096);
    }

    void report(Map<String,Object> completed, Map<String,Object> reopened) throws Exception {
        assertThat(exchange(Map.of("op", "report", "report", Map.of("final", completed, "reopened", reopened))))
                .containsEntry("ok", true);
    }

    private Map<String,Object> exchange(Map<String,?> request) throws Exception {
        var writer = process.outputWriter(UTF_8);
        writer.write(json(request));
        writer.newLine();
        writer.flush();
        var response = new FutureTask<>(process.inputReader(UTF_8)::readLine);
        Thread.startVirtualThread(response);
        String line = response.get(120, TimeUnit.SECONDS);
        if (line == null) throw new EOFException("Operator closed during " + request.get("op"));
        return object(line);
    }

    @Override public void close() throws Exception {
        try {
            process.outputWriter(UTF_8).close();
            assertThat(process.waitFor(15, TimeUnit.SECONDS)).as("operator exited after EOF").isTrue();
            assertThat(process.exitValue()).isZero();
        } finally {
            if (process.isAlive()) process.destroyForcibly();
        }
    }
}
