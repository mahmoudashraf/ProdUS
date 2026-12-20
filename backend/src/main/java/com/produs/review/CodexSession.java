package com.produs.review;

import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;

import java.io.IOException;
import java.net.InetSocketAddress;
import java.nio.file.*;
import java.nio.file.attribute.PosixFilePermissions;
import java.util.*;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.FutureTask;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.function.BooleanSupplier;

import static com.produs.review.CodexReadiness.*;
import static com.produs.review.ReviewJson.*;
import static java.nio.charset.StandardCharsets.UTF_8;

/** Per-job CLI home. The CLI has a loopback credential, not the provider key. */
final class CodexSession {
    private final Path binary;
    private final Path root;
    private final int timeoutSeconds;

    CodexSession(Path binary, Path root) {
        this(binary, root, 20);
    }

    CodexSession(Path binary, Path root, int timeoutSeconds) {
        this.binary = binary;
        this.root = root;
        this.timeoutSeconds = timeoutSeconds;
    }

    boolean ready() {
        return Files.isExecutable(binary) && Files.isDirectory(root, LinkOption.NOFOLLOW_LINKS) && Files.isWritable(root);
    }

    Path root() {
        return root;
    }

    interface Completion {
        Answer complete(List<Map<String,String>> messages) throws IOException;
    }

    Optional<Result> run(Task task, List<Map<String,String>> history, BooleanSupplier active,
                         Completion complete) throws IOException {
        Path home = root.resolve(task.job().toString());
        if (task.thread() == null)
            Files.createDirectory(home, PosixFilePermissions.asFileAttribute(PosixFilePermissions.fromString("rwx------")));
        if (!Files.isDirectory(home, LinkOption.NOFOLLOW_LINKS)) throw denied();
        boolean evidence = task.phase().equals("SECURITY_DETAIL");
        if (evidence) ReviewSkill.prepare(home, task.thread() == null);
        var relay = new Relay(history, complete, evidence);
        var server = HttpServer.create(new InetSocketAddress("127.0.0.1",0),1);
        Process process = null;
        try {
            server.createContext("/v1/responses",relay::handle);
            server.start();
            var builder = new ProcessBuilder(command(server.getAddress().getPort(),task.thread(),evidence))
                    .directory(home.toFile()).redirectError(ProcessBuilder.Redirect.DISCARD);
            builder.environment().clear();
            builder.environment().putAll(Map.of("HOME", home.toString(), "CODEX_HOME",home.toString(),
                    "PATH","/usr/local/bin:/usr/bin:/bin","PRODUS_LOCAL_RELAY",relay.token));
            process = builder.start();
            if (evidence) {
                var result = EvidenceAppServer.review(process, home, history.getLast().get("content"),
                        timeoutSeconds, active);
                var answer = relay.answer;
                if (answer == null || !answer.finding().equals(result.text())) throw denied();
                return Optional.of(new Result(result.thread(), answer.finding(), answer.input(), answer.output()));
            }
            // Drain the pipe during the turn, including when the prompt or reply exceeds its capacity.
            Process cli = process;
            var input = new FutureTask<Void>(() -> {
                try (var stdin = cli.getOutputStream()) {
                    stdin.write(history.getLast().get("content").getBytes(UTF_8));
                }
                return null;
            });
            var output = new FutureTask<byte[]>(() -> {
                try (var stdout = cli.getInputStream()) {
                    return stdout.readNBytes(MAX_BODY + 1);
                }
            });
            long until = System.nanoTime() + TimeUnit.SECONDS.toNanos(timeoutSeconds);
            Thread.startVirtualThread(output);
            Thread.startVirtualThread(input);
            while (!process.waitFor(350,TimeUnit.MILLISECONDS) || !input.isDone() || !output.isDone()) {
                if (!active.getAsBoolean() || System.nanoTime() >= until) return Optional.empty();
                if (!process.isAlive()) Thread.sleep(10);
            }
            if (process.exitValue()!=0 || relay.answer == null || System.nanoTime() >= until) return Optional.empty();
            input.get();
            byte[] stdout = output.get();
            if (stdout.length > MAX_BODY) return Optional.empty();
            UUID thread = result(new String(stdout, UTF_8), task.thread(), relay.answer.finding());
            return Optional.of(new Result(thread,relay.answer.finding(),relay.answer.input(),relay.answer.output()));
        } catch (ExecutionException ioFailure) {
            return Optional.empty();
        } catch (InterruptedException interrupted) {
            Thread.currentThread().interrupt();
            return Optional.empty();
        } finally {
            if (process != null && process.isAlive()) {
                process.descendants().forEach(ProcessHandle::destroyForcibly);
                process.destroyForcibly();
            }
            server.stop(0);
            // The one-turn evidence server never needs to resume, unlike source jobs.
            if (evidence) {
                try (var entries = Files.walk(home)) {
                    for (var path : entries.sorted(Comparator.reverseOrder()).toList()) Files.deleteIfExists(path);
                }
            }
        }
    }

    Process startRepositoryServer(Path home, int port, String token) throws IOException {
        // The CLI is launched from the isolated job home, never from an untrusted project.
        // Only its native commands can read the checkout. No user configuration or provider
        // credentials are inherited by those commands.
        var args = new ArrayList<>(List.of(binary.toString(),"app-server","--listen","stdio://"));
        for (var setting : List.of(
                "default_permissions=\"review\"",
                "permissions.review.filesystem={\":minimal\"=\"read\",\":workspace_roots\"={\".\"=\"read\"}}",
                "permissions.review.network.enabled=false",
                "model_provider=\"localrelay\"",
                "model_providers.localrelay={name=\"ProdUS\",base_url=\"http://127.0.0.1:" + port
                + "/v1\",env_key=\"PRODUS_LOCAL_RELAY\",wire_api=\"responses\",request_max_retries=0,"
                + "stream_max_retries=0,supports_websockets=false}",
                "shell_environment_policy.inherit=\"none\"",
                "shell_environment_policy.set={PATH=\"/usr/local/bin:/usr/bin:/bin\"}",
                "model_reasoning_effort=\"medium\"", "approval_policy=\"never\"",
                "project_doc_max_bytes=0", "web_search=\"disabled\"", "features.hooks=false",
                "features.apps=false", "features.plugins=false", "features.multi_agent=false",
                "features.shell_snapshot=false", "features.goals=false")) {
            args.add("-c");
            args.add(setting);
        }
        var builder = new ProcessBuilder(args)
                .directory(home.toFile()).redirectError(ProcessBuilder.Redirect.DISCARD);
        builder.environment().clear();
        builder.environment().putAll(Map.of("HOME",home.toString(), "CODEX_HOME",home.toString(),
                "PATH","/usr/local/bin:/usr/bin:/bin", "PRODUS_LOCAL_RELAY",token));
        return builder.start();
    }

    private List<String> command(int port, UUID thread, boolean evidence) {
        var args = new ArrayList<>(List.of(binary.toString()));
        if (evidence) args.addAll(List.of("app-server", "--listen", "stdio://"));
        else args.addAll(List.of("exec","--json","--sandbox","read-only",
                "--skip-git-repo-check","--ignore-user-config","--ignore-rules","-m",MODEL));
        for (var setting : List.of("model_provider=\"localrelay\"",
                "model_providers.localrelay={name=\"ProdUS\",base_url=\"http://127.0.0.1:" + port
                + "/v1\",env_key=\"PRODUS_LOCAL_RELAY\",wire_api=\"responses\",request_max_retries=0,"
                + "stream_max_retries=0,supports_websockets=false}", "web_search=\"disabled\"",
                "approval_policy=\"never\"","features.shell_tool=false","features.multi_agent=false",
                "features.hooks=false","features.apps=false","features.plugins=false",
                "features.shell_snapshot=false","features.unified_exec=false")) {
            args.add("-c");
            args.add(setting);
        }
        if (evidence) return args;
        if (thread != null) args.addAll(List.of("resume",thread.toString()));
        args.add("-");
        return args;
    }

    static UUID result(String stdout, UUID expected, String finding) {
        UUID actual = null;
        boolean started = false, received = false, done = false;
        for (var line : stdout.lines().toList()) {
            var event = object(line);
            if (done) throw invalid();
            switch (id(event,"type")) {
                case "thread.started" -> {
                    if (actual != null) throw invalid();
                    actual = UUID.fromString(id(event,"thread_id"));
                    if (expected != null && !expected.equals(actual)) throw denied();
                }
                case "turn.started" -> {
                    if (actual == null || started) throw invalid();
                    started = true;
                }
                case "item.completed" -> {
                    if (!(event.get("item") instanceof Map<?,?> item)) throw invalid();
                    if (!started && "error".equals(item.get("type"))
                            && String.valueOf(item.get("message")).startsWith("Model metadata for ")) continue;
                    if (!started || received || !"agent_message".equals(item.get("type"))
                            || !finding.equals(item.get("text"))) throw invalid();
                    received = true;
                }
                case "turn.completed" -> {
                    if (!received) throw invalid();
                    done = true;
                }
                default -> throw invalid();
            }
        }
        if (!done) throw invalid();
        return actual;
    }

    /** Accept only the exact CLI transcript. Discard tools, environment, file paths and developer prompts. */
    static List<Map<String,String>> transcript(Map<String,Object> request) {
        if (!MODEL.equals(request.get("model")) || !(request.get("input") instanceof List<?> items)) throw invalid();
        List<Map<String,String>> messages = new ArrayList<>();
        for (var entry : items) {
            if (!(entry instanceof Map<?,?> item) || !"message".equals(item.get("type"))) throw invalid();
            if ("developer".equals(item.get("role"))) continue;
            if (!(item.get("role") instanceof String role) || !List.of("user","assistant").contains(role)
                    || !(item.get("content") instanceof List<?> parts) || parts.size()!=1
                    || !(parts.getFirst() instanceof Map<?,?> part) || !(part.get("text") instanceof String body))
                throw invalid();
            if (role.equals("user") && body.startsWith("<environment_context>")) continue;
            messages.add(Map.of("role",role,"content",body));
        }
        return messages;
    }

    private static final class Relay {
        private final String token = UUID.randomUUID().toString();
        private final AtomicBoolean used = new AtomicBoolean();
        private final List<Map<String,String>> history;
        private final Completion complete;
        private final boolean evidence;
        private volatile Answer answer;

        Relay(List<Map<String,String>> history, Completion complete, boolean evidence) {
            this.history = history;
            this.complete = complete;
            this.evidence = evidence;
        }

        void handle(HttpExchange exchange) throws IOException {
            try (exchange) {
                try {
                    if (!"POST".equals(exchange.getRequestMethod()) || !"/v1/responses".equals(exchange.getRequestURI().toString())
                            || !("Bearer "+token).equals(exchange.getRequestHeaders().getFirst("Authorization"))
                            || !used.compareAndSet(false,true)) throw denied();
                    byte[] body = exchange.getRequestBody().readNBytes(131073);
                    if (body.length > 131072) throw denied();
                    var messages = evidence ? EvidenceAppServer.transcript(object(body)) : transcript(object(body));
                    if (!history.equals(messages)) throw denied();
                    answer = complete.complete(messages);
                    byte[] stream = stream(answer);
                    exchange.getResponseHeaders().set("Content-Type","text/event-stream");
                    exchange.sendResponseHeaders(200,stream.length);
                    exchange.getResponseBody().write(stream);
                } catch (RuntimeException | IOException failure) {
                    if (exchange.getResponseCode() == -1) exchange.sendResponseHeaders(400,-1);
                }
            }
        }

        // Adapt the validated, tool-free provider result to the CLI's streaming Responses transport.
        private byte[] stream(Answer answer) {
            String responseId = "resp_" + UUID.randomUUID();
            var item = Map.of("id","msg_"+UUID.randomUUID(),"role","assistant","type","message","status","completed",
                    "content",List.of(Map.of("type","output_text","text",answer.finding(),"annotations",List.of())));
            var response = Map.of("id",responseId,"object","response","status","completed","output",List.of(item),
                    "usage",Map.of("input_tokens",answer.input(),"output_tokens",answer.output(),
                            "total_tokens",answer.input()+answer.output()));
            var start = new HashMap<String,Object>(item);
            start.put("status","in_progress");
            start.put("content",List.of());
            StringBuilder sse = new StringBuilder();
            for (var frame : List.of(
                    Map.of("type","response.created","response",Map.of("id",responseId,"status","in_progress","output",List.of())),
                    Map.of("type","response.output_item.added","output_index",0,"item",start),
                    Map.of("type","response.output_item.done","output_index",0,"item",item),
                    Map.of("type","response.completed","response",response)))
                sse.append("event: ").append(frame.get("type")).append("\ndata: ").append(json(frame)).append("\n\n");
            return sse.toString().getBytes(UTF_8);
        }
    }
}
