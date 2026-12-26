package com.produs.review;

import java.io.IOException;
import java.nio.file.*;
import java.util.*;
import java.util.concurrent.atomic.AtomicReference;
import java.util.function.BooleanSupplier;

import static com.produs.review.OpenAiEvidenceClient.*;
import static com.produs.review.ReviewJson.*;
import static java.nio.charset.StandardCharsets.UTF_8;

/** The existing second call, not a new scan or an additional model request. */
final class SecurityDetail {
    enum Category {
        SECRET_EXPOSURE, DATA_PRIVACY_RISK, AUTH_ACCESS_CONTROL, DEPENDENCY_VULNERABILITY,
        API_SECURITY, INFRASTRUCTURE_EXPOSURE, DEPLOYMENT_RUNTIME_RISK
    }

    static Category category(String value) {
        for (var allowed : Category.values()) if (allowed.name().equals(value)) return allowed;
        return null;
    }

    record Advice(String limitation, String fix, String verification) {}

    static Advice advice(Map<String,Object> result) {
        var advice = new Advice(text(result,"limitation",240), text(result,"fix",360),
                text(result,"verification",240));
        for (String line : List.of(advice.limitation(), advice.fix(), advice.verification()))
            if (line.chars().anyMatch(Character::isISOControl) || line.contains("://")) throw invalid();
        return advice;
    }

    private final CodexSession session;
    private final OpenAiEvidenceClient provider;

    SecurityDetail(CodexSession session, OpenAiEvidenceClient provider) {
        this.session = session;
        this.provider = provider;
    }

    Optional<Decision> review(UUID job, Signal signal, Category category, BooleanSupplier active) {
        if (session == null || !session.ready() || signal.state() == null || category == null || !active.getAsBoolean())
            return Optional.empty();
        Path home = session.root().resolve(job.toString());
        var task = new CodexReadiness.Task(job, null, "SECURITY_DETAIL", List.of());
        String input = json(Map.of("savedFinding", signal, "category", category));
        var messages = List.of(Map.of("role","user","content",input));
        var parsed = new AtomicReference<Decision>();
        try {
            var result = session.run(task, messages, active, transcript -> {
                byte[] payload = request(ReviewSkill.instructions(home),transcript.getFirst().get("content"));
                if (!active.getAsBoolean()) throw denied();
                var decision = provider.parse(provider.requestOnce(payload).orElseThrow(),1,true);
                parsed.set(decision);
                return new CodexReadiness.Answer(json(decision.advice()),decision.inputTokens(),decision.outputTokens());
            });
            // Publish only after the CLI returned exactly the validated answer.
            return result.map(ignored -> parsed.get());
        } catch (RuntimeException | IOException failure) {
            return Optional.empty();
        }
    }

    static byte[] request(String skill, String input) {
        var prose = Map.of("type","string");
        var fields = Map.of("focus",Map.of("type","integer","enum",List.of(1)),
                "reason",Map.of("type","string","enum",Reason.values()),
                "check",Map.of("type","string","enum",NextCheck.values()),
                "fix",prose,"verification",prose,"limitation",prose);
        var format = Map.of("type","json_schema","name","security_finding_advice","strict",true,
                "schema",Map.of("type","object","properties",fields,"required",fields.keySet().stream().sorted().toList(),
                        "additionalProperties",false));
        String instructions = skill + "\nOnly the category and saved metadata are known. The report text, "
                + "app features, roles and implementation are unknown. Do not invent a workflow or component. "
                + "For authentication/access control, distinguish identity from permission and do not assume which is missing. "
                + "Use a conditional recommendation and one concrete expected result for a future check. "
                + "Output only the schema, "
                + "with each free-text field under 200 characters. No commands, URLs or claims of verification.";
        var body = Map.of("model", MODEL, "store",false, "service_tier","default","max_output_tokens",256,
                "instructions",instructions,"input",input,"text",Map.of("format",format));
        byte[] bytes = json(body).getBytes(UTF_8);
        if (bytes.length > 8192) throw invalid();
        return bytes;
    }
}
