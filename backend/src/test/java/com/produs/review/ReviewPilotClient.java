package com.produs.review;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.time.Instant;
import java.util.*;

import static com.produs.review.ReviewJson.json;
import static com.produs.review.ReviewJson.object;
import static java.nio.charset.StandardCharsets.UTF_8;

/** Local HTTP driver for a single disposable grant. Never submits a Runtime goal or signs an assessment. */
final class ReviewPilotClient implements AutoCloseable {
    private final HttpClient http = HttpClient.newBuilder().proxy(HttpClient.Builder.NO_PROXY)
            .connectTimeout(Duration.ofSeconds(5)).followRedirects(HttpClient.Redirect.NEVER).build();
    private final URI origin;
    private final ReviewProperties config;

    ReviewPilotClient(int port, ReviewProperties config) {
        origin = URI.create("https://127.0.0.1:" + port);
        this.config = config;
    }

    private HttpRequest signed(String path, Map<String, Object> body) {
        String timestamp = Long.toString(Instant.now().getEpochSecond());
        String nonce = UUID.randomUUID().toString();
        byte[] bytes = json(body).getBytes(UTF_8);
        return request(path, bytes)
                .header(ReviewSignatures.KEY, config.getRuntimeKeyId())
                .header(ReviewSignatures.TIMESTAMP, timestamp)
                .header(ReviewSignatures.NONCE, nonce)
                .header(ReviewSignatures.SIGNATURE,
                        ReviewSignatures.sign(config.getRuntimeSecret(), "POST", path, timestamp, nonce, bytes)).build();
    }

    Map<String, Object> authorize(String path, Map<String, Object> body, boolean exercise) throws Exception {
        var request = signed(path, body);
        var grant = send(request, 200);
        if (exercise) send(request, 401);
        return grant;
    }

    private void reportObservation(Map<?, ?> event) throws Exception {
        String path = ReviewController.BASE + config.getBindingId() + "/events";
        Map<String, Object> progress = Map.of("version", 1, "type", "progress",
                "reviewGrantRef", event.get("reviewGrantRef"), "snapshotRef", event.get("snapshotRef"),
                "runId", event.get("runId"), "cursor", event.get("eventId"), "status", event.get("type"),
                "progress", event.get("sequence"));
        var first = send(signed(path, progress), 202);
        var retry = send(signed(path, progress), 202);
        if (!"stored".equals(first.get("disposition")) || !"duplicate".equals(retry.get("disposition")))
            throw new IllegalStateException("Progress callback was not reconciled");
    }

    Map<String, Object> exercise(Map<String, Object> grant) throws Exception {
        String run = UUID.randomUUID().toString();
        var common = Map.of("version", 1, "reviewGrantRef", grant.get("reviewGrantRef"),
                "snapshotRef", grant.get("snapshotRef"), "runId", run, "delegationId", UUID.randomUUID().toString(),
                "deadline", Instant.now().plusSeconds(45).toString());
        var start = new HashMap<>(common);
        start.put("instruction", "Inventory the approved synthetic scanner evidence.");
        start.put("evidenceScope", grant.get("evidenceScope"));
        start.put("commandId", UUID.randomUUID().toString());
        var receipt = tool("start", start);
        if (!"accepted".equals(receipt.get("status")) || !receipt.equals(tool("start", start)))
            throw new IllegalStateException("Start receipt was not replayed");
        boolean steered = false;
        while (Instant.now().isBefore(Instant.parse((String) common.get("deadline")))) {
            Thread.sleep(800);
            var lookup = new HashMap<>(common);
            lookup.put("commandId", UUID.randomUUID().toString());
            lookup.put("fromSequence", 1);
            var status = tool("status", lookup);
            if (!receipt.get("jobId").equals(status.get("jobId"))) throw new IllegalStateException("Wrong job");
            var events = (List<?>) status.get("events");
            if (!steered && !events.isEmpty()) {
                var observation = (Map<?, ?>) events.getFirst();
                if (!"observation".equals(observation.get("type"))) throw new IllegalStateException("Missing inventory");
                reportObservation(observation);
                var steer = new HashMap<>(common);
                steer.put("commandId", UUID.randomUUID().toString());
                steer.put("jobId", receipt.get("jobId"));
                steer.put("expectedJobRevision", status.get("jobRevision"));
                steer.put("instruction", "Request severity and confidence for this inventory.");
                steer.put("evidenceRefs", ((Map<?, ?>) observation.get("data")).get("evidenceRefs"));
                if (!"applied".equals(tool("steer", steer).get("status"))) throw new IllegalStateException("Steer rejected");
                steered = true;
            }
            if ("completed".equals(status.get("jobState"))) {
                if (!steered || events.size() != 3 || !"observation".equals(((Map<?, ?>) events.get(1)).get("type"))
                        || !"completed".equals(((Map<?, ?>) events.getLast()).get("type"))
                        || !grant.get("evidenceScope").equals(status.get("coverage")))
                    throw new IllegalStateException("Missing steer observation or incomplete replay");
                return receipt;
            }
        }
        throw new IllegalStateException("Pilot job did not complete within the deadline");
    }

    private Map<String, Object> tool(String operation, Map<String, Object> args) throws Exception {
        String id = UUID.randomUUID().toString();
        var call = Map.of("jsonrpc", "2.0", "id", id, "method", "tools/call",
                "params", Map.of("name", "produs.review." + operation, "arguments", args));
        var response = send(request("/mcp", json(call).getBytes(UTF_8)).header("X-MCP-API-KEY", config.getMcpKey()).build(), 200);
        if (!id.equals(response.get("id")) || !(response.get("result") instanceof Map<?, ?> result)
                || !Boolean.FALSE.equals(result.get("isError")) || !(result.get("structuredContent") instanceof Map<?, ?> data)
                || !args.get("commandId").equals(data.get("commandId")) || !args.get("runId").equals(data.get("runId"))
                || !args.get("delegationId").equals(data.get("delegationId")))
            throw new IllegalStateException("Unconfirmed MCP " + operation);
        return object(json(data));
    }

    private HttpRequest.Builder request(String path, byte[] bytes) {
        URI uri = origin.resolve(path);
        if (!origin.getAuthority().equals(uri.getAuthority()) || !"https".equals(uri.getScheme()))
            throw new IllegalArgumentException("Not a pilot endpoint");
        return HttpRequest.newBuilder(uri).timeout(Duration.ofSeconds(10)).header("Content-Type", "application/json")
                .POST(HttpRequest.BodyPublishers.ofByteArray(bytes));
    }

    private Map<String, Object> send(HttpRequest request, int expected) throws Exception {
        var response = http.send(request, HttpResponse.BodyHandlers.ofByteArray());
        if (response.statusCode() != expected) throw new IllegalStateException("Unexpected HTTP " + response.statusCode());
        return expected == 200 || expected == 202 ? object(response.body()) : Map.of();
    }

    @Override
    public void close() {
        http.close();
    }
}
