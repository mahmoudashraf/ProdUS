package com.produs.review;

import com.sun.net.httpserver.HttpServer;

import java.io.*;
import java.net.InetSocketAddress;
import java.nio.file.*;
import java.nio.file.attribute.PosixFilePermissions;
import java.util.*;
import java.util.concurrent.*;
import java.util.function.BooleanSupplier;

import static com.produs.review.ReviewJson.*;
import static java.nio.charset.StandardCharsets.UTF_8;

/** Codex owns the tool loop. Resume the original per-job rollout, never a new thread on resume failure. */
final class RepositorySession {
    private final BufferedReader input;
    private final BufferedWriter output;
    private final RepositoryTurn turn;

    private RepositorySession(Process process, RepositoryTurn turn) {
        this.input = process.inputReader(UTF_8);
        this.output = process.outputWriter(UTF_8);
        this.turn = turn;
    }

    static CodexReadiness.Result run(CodexSession session, CodexReadiness.Task task, RepositoryTurn turn,
                                     BooleanSupplier active) throws IOException {
        var home = session.root().resolve(task.job().toString());
        boolean fresh = task.thread() == null;
        if (fresh) Files.createDirectory(home, PosixFilePermissions.asFileAttribute(PosixFilePermissions.fromString("rwx------")));
        if (!Files.isDirectory(home,LinkOption.NOFOLLOW_LINKS)) throw denied();
        var method = task.method();
        var skill = method == null ? null : method.input(home.toRealPath());
        var server = HttpServer.create(new InetSocketAddress("127.0.0.1",0), 1);
        try {
            server.createContext("/v1/responses",turn::handle);
            server.start();
            Process cli = session.startRepositoryServer(home,server.getAddress().getPort(),turn.token);
            try {
                var result = new FutureTask<>(() -> new RepositorySession(cli,turn).run(home.toRealPath(),task.thread(),skill));
                // This loop blocks on CLI pipes and waits for Git under the tool lock.
                // On Java 21 it must not occupy the only virtual-thread carrier.
                Thread.ofPlatform().daemon().name("repository-codex-session").start(result);
                while (active.getAsBoolean()) {
                    try {
                        return result.get(250,TimeUnit.MILLISECONDS);
                    } catch (TimeoutException pending) {
                        // Keep checking cancellation while a request is outstanding.
                    }
                }
                throw denied();
            } catch (ExecutionException failed) {
                throw new IOException("Repository turn failed",failed.getCause());
            } catch (InterruptedException interrupted) {
                Thread.currentThread().interrupt();
                throw new IOException("Repository turn interrupted");
            } finally {
                cli.descendants().forEach(ProcessHandle::destroyForcibly);
                cli.destroyForcibly();
            }
        } finally {
            server.stop(0);
        }
    }

    private CodexReadiness.Result run(Path home, UUID previous, Map<String,String> skill) throws IOException {
        request(1,"initialize",Map.of("clientInfo",Map.of("name","produs","version","1.0"),
                "capabilities",Map.of("experimentalApi",true)));
        send(Map.of("method","initialized"));
        var inputs = new ArrayList<Map<String,String>>();
        if (skill != null) {
            var roots = request(4, "skills/list", Map.of("cwds", List.of(home.toString()), "forceReload",true));
            if (!(roots.get("data") instanceof List<?> list) || list.size()!=1
                    || !(list.getFirst() instanceof Map<?,?> root) || !(root.get("skills") instanceof List<?> skills)
                    || skills.stream().noneMatch(s -> s instanceof Map<?,?> item && skill.get("path").equals(item.get("path"))
                    && skill.get("name").equals(item.get("name")) && Boolean.TRUE.equals(item.get("enabled"))))
                throw denied();
            inputs.add(skill);
        }
        inputs.add(Map.of("type","text","text",turn.input()));
        var params = new HashMap<String,Object>();
        params.put("cwd",home.toString());
        params.put("modelProvider","localrelay");
        params.put("model",CodexReadiness.MODEL);
        params.put("approvalPolicy","never");
        params.put("sandbox","read-only");
        if (previous == null) params.put("dynamicTools",RepositoryExplorer.tools());
        else params.put("threadId",previous.toString());
        var result = request(2,previous==null ? "thread/start" : "thread/resume",params);
        if (!(result.get("thread") instanceof Map<?,?> thread)) throw invalid();
        UUID threadId = UUID.fromString((String)thread.get("id"));
        if (previous != null && !previous.equals(threadId)) throw denied();
        var start = request(3,"turn/start", Map.of("threadId", threadId.toString(),
                "input",inputs));
        if (!(start.get("turn") instanceof Map<?,?> started) || !(started.get("id") instanceof String turnId))
            throw invalid();
        String answer = null;
        for (int i=0; i<4096; i++) {
            var event = read();
            var method = event.get("method");
            if (event.containsKey("id")) {
                if (!"item/tool/call".equals(method) || !(event.get("params") instanceof Map<?,?> call)
                        || !threadId.toString().equals(call.get("threadId")) || !turnId.equals(call.get("turnId")))
                    throw denied();
                String value = turn.tool(call);
                send(Map.of("id",event.get("id"),"result",Map.of("success",true,
                        "contentItems",List.of(Map.of("type","inputText","text",value)))));
                continue;
            }
            if (!(event.get("params") instanceof Map<?,?> info) || !threadId.toString().equals(info.get("threadId")))
                continue;
            if ("item/completed".equals(method) && turnId.equals(info.get("turnId"))
                    && info.get("item") instanceof Map<?,?> item && "agentMessage".equals(item.get("type"))) {
                if (answer != null || !(item.get("text") instanceof String text)) throw denied();
                answer = text;
            }
            if ("turn/completed".equals(method)) {
                if (!(info.get("turn") instanceof Map<?,?> done) || !"completed".equals(done.get("status"))
                        || !turnId.equals(done.get("id"))) throw invalid();
                return turn.finish(threadId,answer);
            }
        }
        throw invalid();
    }

    private void send(Map<String,Object> value) throws IOException {
        output.write(json(value));
        output.newLine();
        output.flush();
    }

    private Map<String,Object> read() throws IOException {
        var line = input.readLine();
        if (line == null || line.length()>524288) throw invalid();
        var event = object(line);
        if (event.containsKey("error")) throw invalid();
        return event;
    }

    private Map<?,?> request(int id, String method, Map<String,Object> params) throws IOException {
        send(Map.of("id",id,"method",method,"params",params));
        for (int i=0;i<128;i++) {
            var reply = read();
            if (reply.containsKey("method") && reply.containsKey("id")) throw denied();
            if (Integer.valueOf(id).equals(reply.get("id")) && reply.get("result") instanceof Map<?,?> value)
                return value;
        }
        throw invalid();
    }
}
