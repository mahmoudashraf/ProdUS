package com.produs.review;

import java.io.*;
import java.nio.file.Path;
import java.util.*;
import java.util.concurrent.*;
import java.util.function.BooleanSupplier;

import static com.produs.review.ReviewJson.*;
import static java.nio.charset.StandardCharsets.UTF_8;

/** One ephemeral stdio turn. The server never listens on a public socket. */
final class EvidenceAppServer {
    private final BufferedReader input;
    private final BufferedWriter output;

    private EvidenceAppServer(Process cli) {
        input = cli.inputReader(UTF_8);
        output = cli.outputWriter(UTF_8);
    }

    record Reply(UUID thread, String text) {}

    static Reply review(Process cli, Path home, String text, int seconds, BooleanSupplier active)
            throws InterruptedException, ExecutionException, IOException {
        long end = System.nanoTime() + TimeUnit.SECONDS.toNanos(seconds);
        var call = new FutureTask<>(() -> new EvidenceAppServer(cli).run(home.toRealPath(), text));
        Thread.startVirtualThread(call);
        while (active.getAsBoolean() && System.nanoTime() < end) {
            try {
                return call.get(250, TimeUnit.MILLISECONDS);
            } catch (TimeoutException pending) {
                // Recheck cancellation while waiting for the next protocol message.
            }
        }
        throw new IOException("Review no longer active");
    }

    private Reply run(Path home, String text) throws IOException {
        request(1, "initialize", Map.of("clientInfo", Map.of("name","produs","version","1.0")));
        send(Map.of("method","initialized"));
        String path = ReviewSkill.manifest(home).toString();
        var roots = request(2, "skills/list", Map.of("cwds", List.of(home.toString()), "forceReload",true));
        if (!(roots.get("data") instanceof List<?> list) || list.size()!=1
                || !(list.getFirst() instanceof Map<?,?> root) || !(root.get("skills") instanceof List<?> skills)
                || skills.stream().noneMatch(s -> s instanceof Map<?,?> skill && path.equals(skill.get("path"))
                && ReviewSkill.NAME.equals(skill.get("name")) && Boolean.TRUE.equals(skill.get("enabled"))))
            throw denied();
        var start = request(3, "thread/start", Map.of("model",OpenAiEvidenceClient.MODEL,
                "modelProvider","localrelay", "cwd",home.toString(), "ephemeral",true,
                "approvalPolicy","never","sandbox","read-only"));
        if (!(start.get("thread") instanceof Map<?,?> thread)) throw invalid();
        UUID id = UUID.fromString((String)thread.get("id"));
        var turn = request(4, "turn/start", Map.of("threadId",id.toString(), "input", List.of(
                Map.of("type","skill","name",ReviewSkill.NAME,"path",path),
                Map.of("type","text","text",text))));
        if (!(turn.get("turn") instanceof Map<?,?> started) || !(started.get("id") instanceof String turnId))
            throw invalid();
        String answer = null;
        for (int i = 0; i < 1024; i++) {
            var event = read();
            if (!(event.get("params") instanceof Map<?,?> params) || !id.toString().equals(params.get("threadId")))
                continue;
            if ("item/completed".equals(event.get("method")) && turnId.equals(params.get("turnId"))
                    && params.get("item") instanceof Map<?,?> item && "agentMessage".equals(item.get("type"))) {
                if (answer != null || !(item.get("text") instanceof String message)) throw denied();
                answer = message;
            }
            if ("turn/completed".equals(event.get("method"))) {
                if (!(params.get("turn") instanceof Map<?,?> done) || !turnId.equals(done.get("id"))
                        || !"completed".equals(done.get("status")) || answer == null) throw denied();
                return new Reply(id, answer);
            }
        }
        throw invalid();
    }

    private void send(Map<String,Object> message) throws IOException {
        output.write(json(message));
        output.newLine();
        output.flush();
    }

    private Map<String,Object> read() throws IOException {
        String line = input.readLine();
        if (line == null || line.length() > 131072) throw invalid();
        var event = object(line);
        if (event.containsKey("error") || event.containsKey("method") && event.containsKey("id")) throw denied();
        return event;
    }

    private Map<?,?> request(int id, String method, Map<String,Object> params) throws IOException {
        send(Map.of("id",id,"method",method,"params",params));
        for (int i = 0; i < 100; i++) {
            var event = read();
            if (Integer.valueOf(id).equals(event.get("id")) && event.get("result") instanceof Map<?,?> result)
                return result;
        }
        throw invalid();
    }

    // The provider receives only the trusted, pinned reporting profile and approved metadata.
    static List<Map<String,String>> transcript(Map<String,Object> request) {
        if (!OpenAiEvidenceClient.MODEL.equals(request.get("model"))
                || !(request.get("input") instanceof List<?> items)) throw denied();
        List<Map<String,String>> messages = new ArrayList<>();
        boolean skill = false;
        for (var entry : items) {
            if (!(entry instanceof Map<?,?> item) || !"message".equals(item.get("type"))) throw invalid();
            if ("developer".equals(item.get("role"))) continue;
            if (!"user".equals(item.get("role")) || !(item.get("content") instanceof List<?> parts)) throw denied();
            for (var part : parts) {
                if (!(part instanceof Map<?,?> field) || !(field.get("text") instanceof String body)) throw denied();
                if (body.startsWith("<environment_context>")) continue;
                if (body.startsWith("<skill>") && body.contains("<name>" + ReviewSkill.NAME + "</name>")) {
                    skill = true;
                    continue;
                }
                messages.add(Map.of("role","user","content",body));
            }
        }
        if (!skill) throw denied();
        return messages;
    }
}
