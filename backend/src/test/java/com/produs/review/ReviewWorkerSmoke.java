package com.produs.review;

import java.nio.file.Path;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

import static com.produs.review.ReviewJson.*;
import static java.nio.charset.StandardCharsets.UTF_8;

/** Run with the release jar in an offline, disposable worker. Never reads provider credentials. */
public final class ReviewWorkerSmoke {
    public static void main(String[] args) throws Exception {
        var cli = new CodexSession(Path.of("/usr/local/bin/codex"), Path.of("/review/sessions"));
        if (!cli.ready()) throw new IllegalStateException("Missing CLI or writable session root");
        var stub = new OpenAiEvidenceClient() {
            @Override Optional<byte[]> requestOnce(byte[] body) {
                var request = object(body);
                if (!request.get("instructions").toString().contains("Confidence calibration")
                        || !request.get("input").toString().contains("DEPENDENCY_VULNERABILITY")
                        || request.containsKey("tools")) throw denied();
                var reply = Map.of("focus",1,"check","CORROBORATE","reason","LIMITED_CONTEXT",
                        "limitation","Version not confirmed.", "fix","If affected, upgrade the dependency.",
                        "verification","Check the installed version.");
                var message = Map.of("type","message","role","assistant","status","completed",
                        "content",List.of(Map.of("type","output_text","text",json(reply))));
                return Optional.of(json(Map.of("model",MODEL,"status","completed","output",List.of(message),
                        "usage",Map.of("input_tokens",800,"output_tokens",88))).getBytes(UTF_8));
            }
        };
        var reviewer = new SecurityDetail(cli, stub);
        var signal = new OpenAiEvidenceClient.Signal("SCAN_RESULT","HIGH","MEDIUM","OPEN","REDACTED");
        for (int i = 0; i < 2; i++) {
            var decision = reviewer.review(UUID.randomUUID(),signal,SecurityDetail.Category.DEPENDENCY_VULNERABILITY,
                    () -> true).orElseThrow(() -> new IllegalStateException("Security skill not confirmed"));
            if (!decision.advice().verification().equals("Check the installed version.")) throw invalid();
        }
        System.out.println("PASS: two isolated Codex app-server jobs, reporting skill, simulated model, no live review");
    }
}
