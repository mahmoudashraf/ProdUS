package com.produs.review;

import java.io.*;
import java.nio.file.*;
import java.util.*;
import com.fasterxml.jackson.databind.ObjectMapper;
import static com.produs.review.ReviewJson.*;
import static java.nio.charset.StandardCharsets.UTF_8;

/** Test-only entry point for the disposable Linux worker. No provider key or network on this host. */
public final class StagingWorker {
    private static final ObjectMapper MAPPER = new ObjectMapper();
    private static final BufferedReader INPUT = new BufferedReader(new InputStreamReader(System.in, UTF_8));

    static class Relay extends OpenAiEvidenceClient {
        private Optional<byte[]> exchange(String method, byte[] body, int timeout) {
            try {
                System.out.println(json(Map.of("op", method, "body", object(body), "timeout", timeout)));
                var response = INPUT.readLine();
                if (response == null) throw new EOFException();
                if (response.equals("null")) return Optional.empty();
                return Optional.of(response.getBytes(UTF_8));
            } catch (IOException ex) {
                throw new UncheckedIOException(ex);
            }
        }
        @Override public Optional<byte[]> nativeTokenCount(byte[] b, int timeout) {
            return exchange("count", b, timeout);
        }
        @Override public Optional<byte[]> nativeResponse(byte[] b, int timeout) {
            return exchange("model", b, timeout);
        }
    }
    public static void main(String[] args) throws Exception {
        Path home = Path.of("/review/sessions");
        Path cli = Path.of("/usr/local/bin/codex");
        RepositoryIsolation.require(cli,home);
        var seed=Path.of("/review/fixture.git");
        var revision=Files.readString(seed.resolve("refs/heads/main")).strip();
        if(!revision.matches("[0-9a-f]{40}"))throw new IllegalStateException("No fixture");
        System.out.println(json(Map.of("revision",revision,"op","ready")));
        var session = new CodexSession(cli,home,65);
        UUID thread=null;
        String line;
        int step=0;
        while((line=INPUT.readLine())!=null) {
            var input=object(line);
            if(!"review".equals(input.get("op"))) throw invalid();
            var task=MAPPER.convertValue(input.get("task"),CodexReadiness.Task.class);
            var target=new ReviewRepository(UUID.fromString(input.get("sourceId").toString()),"GITHUB","team/orders","main",revision);
            if(!Objects.equals(task.thread(),thread) || task.previous().size()!=step) throw denied();
            var runner=new RepositoryReadiness(target,session,new Relay(),new RepositoryCheckout(target,home,null,seed));
            runner.check();
            var result=runner.review(task,()->true).orElseThrow();
            if(thread!=null && !thread.equals(result.thread())) throw denied();
            thread=result.thread();
            step++;
            if(step==3)try(var paths=Files.list(home)){ if(paths.findAny().isPresent()) throw denied(); }
            System.out.println(json(result));
            if(step==3)return;
        }
    }
}
