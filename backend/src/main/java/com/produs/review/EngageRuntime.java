package com.produs.review;

import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

import java.nio.ByteBuffer;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.Instant;
import java.util.*;

import static com.produs.review.ReviewJson.*;
import static com.produs.review.ReviewRuntimeClient.unavailable;
import static java.nio.charset.StandardCharsets.UTF_8;

@Component
@RequiredArgsConstructor
class EngageRuntime {
    private final EngageProperties settings;
    private final ReviewProperties config;
    private final ReviewRuntimeClient client;

    record Approval(String specialistId, String reviewGrantRef, String snapshotRef, String objective) {}
    record Call(String conversation, String work, String key, Map<String,Object> body, Approval approval, String originalScope) {}

    String assignment(Call call) {
        if (call.work() != null) {
            if (call.originalScope() == null || !call.originalScope().matches("assignment:[0-9a-f]{64}")) throw denied();
            return call.originalScope();
        }
        String query = text(call.body(), "query", 8000);
        var approval = call.approval();
        var fields = new ArrayList<>(List.of(approval == null ? "conversation-internal-v1" : "conversation-assignment-v1",
                config.getTenantId(), config.getCustomerId(), config.getDeploymentId(), config.getReleaseId(),
                settings.getOwnerId().toString(), call.conversation(), call.key(), query));
        if (approval != null) fields.addAll(List.of(approval.specialistId(), approval.reviewGrantRef(),
                approval.snapshotRef(), approval.objective()));
        try {
            var digest = MessageDigest.getInstance("SHA-256");
            for (String field : fields) {
                byte[] bytes = field.getBytes(UTF_8);
                digest.update(ByteBuffer.allocate(4).putInt(bytes.length).array());
                digest.update(bytes);
            }
            return "assignment:" + HexFormat.of().formatHex(digest.digest());
        } catch (NoSuchAlgorithmException impossible) {
            throw new IllegalStateException(impossible);
        }
    }

    Map<String,Object> invoke(Call call) {
        settings.target(config);
        String path = "/api/chat/me/conversations/" + call.conversation();
        var scopes = new TreeSet<>(Set.of("chat:query","chat:messages","workflow:execute"));
        Map<String,Object> body = call.body();
        boolean message = call.work() == null;
        if (message) {
            String query = text(body, "query", 8000);
            body = Map.of("query", query, "applicationTask", "CONVERSATION",
                    "specialistApprovals", call.approval() == null ? List.of() : List.of(call.approval()));
            path += "/messages";
        } else {
            if (!validId(call.work())) throw invalid();
            path += "/work/" + call.work() + (body == null ? "" : "/control");
        }
        scopes.add(assignment(call));
        scopes.addAll(settings.getManagerScopes());
        var response = client.exchange(path, call.key(), body, assertion(call.conversation(), scopes,
                body == null ? 90 : ReviewRuntimeClient.START_ASSERTION_SECONDS), message ? 202 : 200);
        return project(call, response);
    }

    List<?> history(String conversation) {
        settings.target(config);
        if (!UUID.fromString(conversation).toString().equals(conversation)) throw denied();
        var response = client.exchange("/api/chat/me/conversations/" + conversation, null, null,
                assertion(conversation, Set.of("chat:conversations"), 90), 200);
        if (!conversation.equals(response.get("id")) || !(response.get("participantMessages") instanceof List<?> messages))
            throw unavailable();
        return messages;
    }

    private String assertion(String conversation, Set<String> scopes, int seconds) {
        String claims = json(Map.ofEntries(
                Map.entry("sub", settings.getOwnerId().toString()), Map.entry("sessionId", conversation),
                Map.entry("subjectType", "END_USER"), Map.entry("callerType", "TRUSTED_BACKEND"),
                Map.entry("authMode", "PRIVATE_RUNTIME_BACKEND_MEDIATED"), Map.entry("scopes", scopes),
                Map.entry("tenantId", config.getTenantId()), Map.entry("deploymentId", config.getDeploymentId()),
                Map.entry("customerId", config.getCustomerId()), Map.entry("iss", config.getIssuer()),
                Map.entry("aud", config.getAudience()), Map.entry("exp", Instant.now().plusSeconds(seconds).toString())));
        String segment = Base64.getUrlEncoder().withoutPadding().encodeToString(claims.getBytes(UTF_8));
        return "Bearer rpa1." + segment + "." + ReviewSignatures.hmac(config.getAssertionSigningKey(), segment);
    }

    private static String symbol(Object value) {
        if (!(value instanceof String text) || !text.matches("[A-Z][A-Z0-9_]{0,63}")) throw unavailable();
        return text;
    }

    // Never relay a generic chat response or diagnostics, even on a successful HTTP status.
    static Map<String,Object> project(Call call, Map<String,Object> response) {
        if (!Boolean.TRUE.equals(response.get("success")) || !call.conversation().equals(response.get("conversationId"))
                || !(response.get("type") instanceof String type) || !("WORK_STATUS".equals(type)
                    || call.work() == null && "WORK_ACCEPTED".equals(type))
                || !(response.get("workId") instanceof String work) || !validId(work)
                || call.work() != null && !call.work().equals(work)
                || !(response.get("goal") instanceof Map<?,?> goal)) throw unavailable();
        var safe = new LinkedHashMap<String,Object>();
        String state = symbol(goal.get("state"));
        safe.put("state", state);
        for (String field : List.of("terminal", "canResume", "reviewedByManager"))
            if (goal.get(field) instanceof Boolean flag) safe.put(field, flag);
        if (goal.get("requestRevision") instanceof Integer revision && revision > 0) safe.put("requestRevision", revision);
        if (goal.get("nextAction") != null) safe.put("nextAction", symbol(goal.get("nextAction")));
        if (goal.get("assignments") instanceof List<?> items) {
            var steps = new ArrayList<Map<String,String>>();
            for (Object item : items) {
                if (!(item instanceof Map<?,?> row) || !(row.get("profile") instanceof String profile)
                        || !validId(profile) || steps.size() >= 24) throw unavailable();
                var step = new LinkedHashMap<>(Map.of("profile", profile, "state", symbol(row.get("state"))));
                if (row.get("execution") instanceof String execution && Set.of("INTERNAL","EXTERNAL").contains(execution))
                    step.put("execution", execution);
                steps.add(step);
            }
            safe.put("assignments", steps);
        }
        if (("WAITING_FOR_INPUT".equals(state) || "PAUSED".equals(state) &&
                Boolean.TRUE.equals(safe.get("canResume")) && "ANSWER_AND_RESUME".equals(safe.get("nextAction")))
                && goal.get("questions") instanceof List<?> questions)
            safe.put("questions", questions.stream().filter(String.class::isInstance).map(String.class::cast)
                    .filter(s -> !s.isBlank() && s.length() <= 2000).limit(10).toList());
        if ("COMPLETE".equals(state) && Boolean.TRUE.equals(safe.get("terminal")) && Boolean.TRUE.equals(safe.get("reviewedByManager"))
                && goal.get("answer") instanceof String answer && !answer.isBlank() && answer.length() <= 64000)
            safe.put("answer", answer);
        String output = json(safe);
        var approval = call.approval();
        if (output.contains("rpa1.") || output.contains("reviewGrantRef") || output.contains("snapshotRef")
                || approval != null && (output.contains(approval.reviewGrantRef()) || output.contains(approval.snapshotRef())
                    || output.contains(approval.objective()))) throw unavailable();
        return Map.of("success", true, "type", type, "conversationId", call.conversation(), "workId", work, "goal", safe);
    }
}
