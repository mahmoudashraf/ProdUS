package com.produs.review;

import com.sun.net.httpserver.HttpExchange;
import java.io.IOException;
import java.util.*;
import java.util.concurrent.TimeUnit;
import java.util.function.BooleanSupplier;

import static com.produs.review.CodexReadiness.MODEL;
import static com.produs.review.ReviewJson.*;
import static java.nio.charset.StandardCharsets.UTF_8;

/**
 * Model connection only. Codex owns the transcript, reasoning, tools and checkout.
 * The worker holds the OpenAI key and accounts for each response against the active grant.
 */
final class RepositoryTurn {
    static final String ASTRA = "gpt-6.3-astra";
    final String model;
    private static final int NORMAL_OUTPUT = 4096;
    private static final int DISCOVERY_OUTPUT = 8192;
    enum Rejection {
        OUTPUT_LIMIT, INCOMPLETE, STATUS, PROVIDER_ERROR, MODEL, INPUT_USAGE, OUTPUT_USAGE,
        EXCESS_OUTPUT, RESERVATION, INACTIVE, EMPTY_OUTPUT
    }

    final String token = UUID.randomUUID().toString();
    private final OpenAiEvidenceClient provider;
    private final BooleanSupplier active;
    private final long deadline;
    private final int reservation;
    private final boolean overview;
    private final boolean extendedOutput;
    record Usage(int ordinal, String model, int input, int output, Integer cached, Integer reasoning,
                 boolean completed) {
        // Standard uncached text rates per response, not billed usage or a reservation.
        long uncachedQuarterMicros() {
            if (ASTRA.equals(model)) return input > 272_000
                    ? 64L * input + 240L * output : 32L * input + 160L * output;
            return 3L * input + 18L * output;
        }
    }
    private final java.util.function.Consumer<Usage> recorder;
    private Rejection rejection;
    private int requestedLimit;
    private int responses;
    private int inputTokens;
    private int lastInputTokens;
    private int outputTokens;
    private boolean failed;
    private String finalText;

    RepositoryTurn(OpenAiEvidenceClient provider, BooleanSupplier active, long deadline) {
        this(provider, active, deadline, ReviewProperties.RepositoryBudget.STANDARD, false);
    }

    RepositoryTurn(OpenAiEvidenceClient provider, BooleanSupplier active, long deadline,
                   ReviewProperties.RepositoryBudget budget, boolean overview) {
        this(provider, active, deadline, budget, overview, false);
    }

    RepositoryTurn(OpenAiEvidenceClient provider, BooleanSupplier active, long deadline,
                   ReviewProperties.RepositoryBudget budget, boolean overview, boolean discovery) {
        this.provider = provider;
        this.active = active;
        this.deadline = deadline;
        this.reservation = budget.micros;
        this.model = budget.model;
        this.recorder = budget.recorder;
        if (recorder != null && !discovery) throw denied();
        this.overview = overview;
        this.extendedOutput = discovery && !overview && budget.micros == ReviewProperties.RepositoryBudget.EXTENDED.micros;
    }

    // Never log prompts, provider payloads, checkout names, or exception messages.
    void diagnose(Throwable failure) {
        for (var cause = failure; cause != null; cause = cause.getCause()) {
            for (var site : cause.getStackTrace()) {
                if (!site.getClassName().startsWith("com.produs.review.")
                        || site.getClassName().equals(ReviewJson.class.getName())) continue;
                System.getLogger(RepositoryTurn.class.getName()).log(System.Logger.Level.WARNING,
                        "Repository turn stopped at {0}.{1}:{2}; responses={3}, input={4}, output={5}, expired={6}, rejection={7}, limit={8}",
                        site.getClassName(), site.getMethodName(), site.getLineNumber(), responses,
                        inputTokens, outputTokens, System.nanoTime() >= deadline, rejection, requestedLimit);
                break;
            }
        }
    }

    int inputTokens() { return inputTokens; }
    int outputTokens() { return outputTokens; }
    Rejection rejection() { return rejection; }

    private RuntimeException reject(Rejection reason) {
        rejection = reason;
        return invalid();
    }

    synchronized void verify(String answer) {
        if (failed || answer == null || !answer.equals(finalText) || !active.getAsBoolean()) throw denied();
        finalText = null;
    }

    synchronized void handle(HttpExchange exchange) throws IOException {
        try (exchange) {
            try {
                if (failed || !"POST".equals(exchange.getRequestMethod())
                        || !"/v1/responses".equals(exchange.getRequestURI().toString())
                        || !("Bearer "+token).equals(exchange.getRequestHeaders().getFirst("Authorization"))
                        || !active.getAsBoolean()) throw denied();
                // Never replay an ambiguous provider request or partially delivered stream.
                failed = true;
                byte[] raw = exchange.getRequestBody().readNBytes(2 * 1024 * 1024 + 1);
                if (raw.length > 2 * 1024 * 1024) throw denied();
                var response = forward(object(raw));
                exchange.getResponseHeaders().set("Content-Type","text/event-stream");
                exchange.sendResponseHeaders(200,response.length);
                try (var body = exchange.getResponseBody()) {
                    body.write(response);
                }
                failed = false;
            } catch (RuntimeException | IOException rejected) {
                diagnose(rejected);
                if (exchange.getResponseCode()==-1) exchange.sendResponseHeaders(400,-1);
            }
        }
    }

    // Astra's native CLI embeds developer tool declarations in the conversation.
    // Expose only its sandboxed command runner and wait, never the collaboration namespace.
    private static boolean executionTool(Object type, Object name) {
        return "custom".equals(type) && "exec".equals(name) || "function".equals(type) && "wait".equals(name);
    }

    private void checkTools(Map<String,Object> request, List<?> inputs) {
        var inline = inputs.stream().filter(i -> i instanceof Map<?,?> m
                && "additional_tools".equals(m.get("type"))).toList();
        if (!ASTRA.equals(model)) {
            if (!inline.isEmpty() || !(request.get("tools") instanceof List<?> tools)
                    || tools.stream().anyMatch(t -> !(t instanceof Map<?,?> tool)
                        || !Set.of("function","custom","namespace").contains(tool.get("type")))) throw denied();
            return;
        }
        if (inline.isEmpty() || request.containsKey("tools")) throw denied();
        var history = new ArrayList<Object>(inputs);
        for (int i=0; i<history.size(); i++) {
            if (!(history.get(i) instanceof Map<?,?> item) || !"additional_tools".equals(item.get("type"))) continue;
            if (!"developer".equals(item.get("role"))
                    || !(item.get("tools") instanceof List<?> groups)) throw denied();
            var permitted = new ArrayList<Object>();
            for (var group : groups) {
                if (!(group instanceof Map<?,?> ns) || !"namespace".equals(ns.get("type"))
                        || !(ns.get("tools") instanceof List<?> tools)) throw denied();
                if (!"functions".equals(ns.get("name"))) continue;
                var allowed = tools.stream().filter(t -> t instanceof Map<?,?> fn
                        && executionTool(fn.get("type"),fn.get("name"))).toList();
                if (allowed.stream().noneMatch(t -> "exec".equals(((Map<?,?>)t).get("name")))) throw denied();
                var restricted = object(json(ns));
                restricted.put("tools",allowed);
                permitted.add(restricted);
            }
            if (permitted.size()!=1) throw denied();
            var declaration = object(json(item));
            declaration.put("tools",permitted);
            history.set(i,declaration);
        }
        request.put("input",history);
    }

    private byte[] forward(Map<String,Object> request) {
        if (!model.equals(request.get("model")) || !Boolean.FALSE.equals(request.get("store"))
                || !(request.get("input") instanceof List<?> inputs) || inputs.isEmpty()) throw denied();
        checkTools(request,inputs);
        int seconds = (int)TimeUnit.NANOSECONDS.toSeconds(deadline - System.nanoTime());
        if (seconds < 2 || !active.getAsBoolean()) throw denied();
        // CLI streaming and client telemetry are transport details, not model inputs.
        request.remove("client_metadata");
        request.put("stream", false);
        request.put("service_tier","default");
        // Quarter-microdollars for gpt-5.4-mini: 3 per input token and 18 per output.
        // Charge uncached rates; allow for protocol overhead before sending, then account actuals.
        int remaining = recorder == null ? reservation * 4 - inputTokens * 3 - outputTokens * 18 : 0;
        // The native thread grows across topics. Before another exploration call,
        // estimate three context replays (explore, answer, correct) with room
        // for new tool output. This is a scheduling hint, not the spend guard.
        long explorationHeadroom = 3L * 3 * (lastInputTokens + 8192) + 18L * (NORMAL_OUTPUT + 2048 + 1024);
        boolean finish = responses > 0 && (seconds <= 32
                || recorder == null && (remaining < explorationHeadroom
                || remaining <= reservation * (overview ? 3 : 1.5)));
        if (finish) {
            request.put("tool_choice", "none");
            addGuidance(request, "Return the structured result now from inspected evidence only. "
                    + "Omit any finding without a verified citation. An empty list is valid.");
        } else if (responses == 0) {
            addGuidance(request, (overview
                    ? "This is brief orientation only. Leave in-depth investigation to the subsequent approved turns. "
                    : "Prioritize the most relevant evidence for this objective. ")
                    + "Use focused command output, group related reads, and finish as soon as evidence suffices.");
        }
        if (recorder == null) {
            requestedLimit = fundedLimit(request, remaining, seconds);
            request.put("max_output_tokens",requestedLimit);
        } else {
            // Let the provider apply its native context/output limits, not a client or proxy reservation.
            request.remove("max_output_tokens");
            request.remove("max_tokens");
            request.remove("max_completion_tokens");
        }
        seconds = (int)TimeUnit.NANOSECONDS.toSeconds(deadline - System.nanoTime());
        if (seconds < 2 || !active.getAsBoolean()) throw denied();
        var reply = object(provider.nativeResponse(json(request).getBytes(UTF_8),Math.min(45,seconds)).orElseThrow());
        if (recorder != null) recordUsage(reply);
        return validate(reply, remaining);
    }

    private int fundedLimit(Map<String,Object> request, int remaining, int seconds) {
        int estimate = json(request).getBytes(UTF_8).length + 1024;
        // Native history contains encrypted reasoning. Bytes become a poor upper bound as
        // a thread grows; count the actual input before denying an otherwise funded call.
        if (remaining > 18 * 512 && remaining < 3 * estimate + 18 * NORMAL_OUTPUT) {
            var countInput = new LinkedHashMap<>(request);
            countInput.keySet().retainAll(Set.of("model","instructions","input","tools","text","reasoning","tool_choice"));
            var raw = provider.nativeTokenCount(json(countInput).getBytes(UTF_8),Math.min(8,seconds));
            if (raw.isPresent()) {
                var measured = object(raw.get());
                if (!"response.input_tokens".equals(measured.get("object"))
                        || !(measured.get("input_tokens") instanceof Integer tokens)
                        || tokens <= 0 || tokens > 2 * 1024 * 1024) throw denied();
                estimate = tokens + 128;
            }
        }
        // Only spend surplus on longer native reasoning. Leave two context replays,
        // a normal answer and a citation correction before raising the output ceiling.
        long reserve = 2L * 3 * (Math.max(estimate, lastInputTokens) + 8192) + 18L * (NORMAL_OUTPUT + 2048);
        int available = remaining - 3 * estimate;
        int limit = extendedOutput && available >= reserve + 18L * DISCOVERY_OUTPUT
                ? DISCOVERY_OUTPUT : Math.min(NORMAL_OUTPUT, available / 18);
        if (limit < 512) throw denied();
        return limit;
    }

    private Integer subset(Object details, String key, int total, Rejection reason) {
        if (details == null) return null;
        if (!(details instanceof Map<?,?> map)) throw reject(reason);
        if (map.get(key)==null) return null;
        if (!(map.get(key) instanceof Integer n) || n < 0 || n > total) throw reject(reason);
        return n;
    }

    private String responseModel(Map<String,Object> reply) {
        Object actual = reply.get("model");
        if (model.equals(actual) || MODEL.equals(model) && (MODEL+"-2026-03-17").equals(actual))
            return (String)actual;
        throw reject(Rejection.MODEL);
    }

    private void recordUsage(Map<String,Object> reply) {
        if (reply.get("usage") == null) return;
        String model = responseModel(reply);
        if (!(reply.get("usage") instanceof Map<?,?> usage)
                || !(usage.get("input_tokens") instanceof Integer in) || in < 0) throw reject(Rejection.INPUT_USAGE);
        if (!(usage.get("output_tokens") instanceof Integer out) || out < 0) throw reject(Rejection.OUTPUT_USAGE);
        recorder.accept(new Usage(responses+1, model, in, out,
                subset(usage.get("input_tokens_details"), "cached_tokens", in, Rejection.INPUT_USAGE),
                subset(usage.get("output_tokens_details"), "reasoning_tokens", out, Rejection.OUTPUT_USAGE),
                "completed".equals(reply.get("status")) && reply.get("error")==null && reply.get("incomplete_details")==null));
    }

    private byte[] validate(Map<String,Object> reply, int remaining) {
        if (reply.get("error") != null) throw reject(Rejection.PROVIDER_ERROR);
        if ("incomplete".equals(reply.get("status")) || reply.get("incomplete_details") != null) {
            boolean capped = reply.get("incomplete_details") instanceof Map<?,?> details
                    && "max_output_tokens".equals(details.get("reason"));
            throw reject(capped ? Rejection.OUTPUT_LIMIT : Rejection.INCOMPLETE);
        }
        if (!"completed".equals(reply.get("status"))) throw reject(Rejection.STATUS);
        responseModel(reply);
        if (!(reply.get("usage") instanceof Map<?,?> usage)
                || !(usage.get("input_tokens") instanceof Integer in) || in <= 0) throw reject(Rejection.INPUT_USAGE);
        if (!(usage.get("output_tokens") instanceof Integer out) || out <= 0) throw reject(Rejection.OUTPUT_USAGE);
        if (recorder == null && out > requestedLimit) throw reject(Rejection.EXCESS_OUTPUT);
        if (recorder == null && 3L*in + 18L*out > remaining) throw reject(Rejection.RESERVATION);
        if (!active.getAsBoolean()) throw reject(Rejection.INACTIVE);
        if (!(reply.get("output") instanceof List<?> items) || items.isEmpty()) throw reject(Rejection.EMPTY_OUTPUT);
        responses++;
        lastInputTokens = in;
        inputTokens = Math.addExact(inputTokens, in);
        outputTokens = Math.addExact(outputTokens, out);
        finalText = null;
        for (var raw : items) {
            if (!(raw instanceof Map<?,?> item) || item.get("status")!=null && !"completed".equals(item.get("status")))
                throw denied();
            if (ASTRA.equals(model) && !Set.of("message","reasoning").contains(item.get("type"))) {
                String type = switch (String.valueOf(item.get("type"))) {
                    case "custom_tool_call" -> "custom";
                    case "function_call" -> "function";
                    default -> throw denied();
                };
                // Responses can omit the namespace for a bare tool name. We advertised only one namespace.
                if (item.get("namespace") != null && !"functions".equals(item.get("namespace"))
                        || !executionTool(type,item.get("name"))) throw denied();
            }
            if ("message".equals(item.get("type")) && !"commentary".equals(item.get("phase"))) {
                if (finalText!=null) throw denied();
                finalText = OpenAiEvidenceClient.completedText(List.of(raw));
            }
        }
        return stream(items,usage);
    }

    private static void addGuidance(Map<String,Object> request, String note) {
        var prior = request.get("instructions");
        if (prior == null) request.put("instructions", note);
        else if (prior instanceof String instructions) request.put("instructions", instructions + "\n\n" + note);
        else throw invalid();
    }

    // Adapt the provider's complete response to the Codex app-server wire format.
    // Forward native items, including encrypted reasoning, without rebuilding history.
    private static byte[] stream(List<?> items, Map<?,?> usage) {
        String id = "resp_"+UUID.randomUUID();
        var sse = new StringBuilder();
        event(sse,Map.of("type","response.created","response",Map.of("id",id,"object","response",
                "status","in_progress","output",List.of())));
        var completed = new ArrayList<Map<String,Object>>();
        for (Object raw : items) {
            var item = object(json(raw));
            item.putIfAbsent("id","item_"+UUID.randomUUID());
            var start = new HashMap<>(item);
            start.put("status","in_progress");
            if (item.containsKey("arguments")) start.put("arguments","");
            if (item.containsKey("content")) start.put("content",List.of());
            event(sse,Map.of("type","response.output_item.added","output_index",completed.size(),"item",start));
            event(sse,Map.of("type","response.output_item.done","output_index",completed.size(),"item",item));
            completed.add(item);
        }
        event(sse,Map.of("type","response.completed","response",Map.of("id",id,"object","response",
                "status","completed","output",completed,"usage",usage)));
        return sse.toString().getBytes(UTF_8);
    }

    private static void event(StringBuilder out, Map<String,?> value) {
        out.append("event: ").append(value.get("type")).append("\ndata: ").append(json(value)).append("\n\n");
    }
}
