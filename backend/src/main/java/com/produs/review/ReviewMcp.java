package com.produs.review;

import com.produs.mcp.LoomAIMcpToolService;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import lombok.RequiredArgsConstructor;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.stereotype.Component;
import org.springframework.web.server.ResponseStatusException;

import java.io.IOException;
import java.util.List;
import java.util.Map;

import static com.produs.review.ReviewJson.*;
import static java.nio.charset.StandardCharsets.UTF_8;

@Component
@RequiredArgsConstructor
@lombok.extern.slf4j.Slf4j
public class ReviewMcp {
    private static final List<String> STREAMABLE = List.of("2025-06-18", "2025-11-25");
    private final ReviewProperties config;
    private final ReviewCommands commands;
    private final LoomAIMcpToolService tools;

    public boolean connection(String key) {
        return config.reviewConnection(key);
    }

    public ResponseEntity<Map<String, Object>> allowlist() {
        return ResponseEntity.ok(Map.of("ready", true, "profile", "produs-review-v1", "tools", ReviewTool.catalog(config.adaptive(), config.isAdaptiveDiscovery())));
    }

    public ResponseEntity<Map<String, Object>> handle(HttpServletRequest http, HttpServletResponse response)
            throws IOException {
        byte[] bytes = http.getInputStream().readNBytes(MAX_BODY + 1);
        if (bytes.length > MAX_BODY) return ResponseEntity.status(HttpStatus.PAYLOAD_TOO_LARGE).build();
        var request = object(bytes);
        if (!"2.0".equals(request.get("jsonrpc"))) throw invalid();
        if ("notifications/initialized".equals(request.get("method"))) return ResponseEntity.accepted().build();
        Object id = request.get("id");
        if (!(id instanceof String s && s.length() <= 128 || id instanceof Integer || id instanceof Long)) throw invalid();
        Map<?, ?> params = request.get("params") instanceof Map<?, ?> p ? p : Map.of();
        String method = String.valueOf(request.get("method"));
        Map<String, Object> result;
        switch (method) {
            case "initialize" -> {
                String version = String.valueOf(params.get("protocolVersion"));
                result = Map.of("protocolVersion", STREAMABLE.contains(version) ? version : "2024-11-05",
                        "capabilities", Map.of("tools", Map.of("listChanged", false)),
                        "serverInfo", Map.of("name", "produs-review", "version", "1.0.0"));
            }
            case "ping" -> result = Map.of();
            case "tools/list" -> result = Map.of("tools", ReviewTool.catalog(config.adaptive(), config.isAdaptiveDiscovery()));
            case "tools/call" -> {
                var tool = ReviewTool.find(String.valueOf(params.get("name"))).orElseThrow(ReviewJson::denied);
                if (!(params.get("arguments") instanceof Map<?, ?> args)) throw invalid();
                Object token = progressToken(http, params);
                if (token != null) {
                    response.setContentType(MediaType.TEXT_EVENT_STREAM_VALUE);
                    response.setCharacterEncoding(UTF_8.name());
                    response.setHeader("Cache-Control", "no-store");
                    response.setHeader("X-Accel-Buffering", "no");
                    frame(response, Map.of("jsonrpc", "2.0", "method", "notifications/progress",
                            "params", Map.of("progressToken", token, "progress", 1, "message", "Checking review scope.")));
                }
                result = call(tool, args);
                if (token != null) {
                    frame(response, rpc(id, result));
                    return null;
                }
            }
            default -> {
                return ResponseEntity.ok(Map.of("jsonrpc", "2.0", "id", id,
                        "error", Map.of("code", -32601, "message", "Unknown method")));
            }
        }
        return ResponseEntity.ok(rpc(id, result));
    }

    @SuppressWarnings("unchecked")
    private Map<String, Object> call(ReviewTool tool, Map<?, ?> arguments) {
        try {
            return tools.toMcpResult(commands.execute(tool, (Map<String, Object>) arguments));
        } catch (ResponseStatusException ex) {
            if (tool == ReviewTool.STEER) log.warn("Review steer not accepted: status {}",ex.getStatusCode().value());
            return error(ex.getStatusCode().value());
        } catch (DuplicateKeyException collision) {
            if (tool == ReviewTool.STEER) log.warn("Review steer not accepted: conflict");
            return error(409);
        } catch (RuntimeException unknown) {
            // Do not suggest a retry or reflect exception text after an uncertain write.
            if (tool == ReviewTool.STEER) log.warn("Review steer delivery not confirmed");
            return error(503);
        }
    }

    private Map<String, Object> error(int code) {
        return tools.toMcpResult(Map.of("status", code == 503 ? "unknown" : "rejected",
                "errors", List.of(Map.of("code", code, "message", "Review request not confirmed"))));
    }

    private Map<String, Object> rpc(Object id, Map<String, Object> result) {
        return Map.of("jsonrpc", "2.0", "id", id, "result", result);
    }

    private Object progressToken(HttpServletRequest http, Map<?, ?> params) {
        if (!config.isProgressEnabled() || !STREAMABLE.contains(String.valueOf(http.getHeader("MCP-Protocol-Version")))
                || !(params.get("_meta") instanceof Map<?, ?> meta)
                || MediaType.parseMediaTypes(http.getHeader("Accept")).stream().noneMatch(t ->
                t.getQualityValue() > 0 && "text".equals(t.getType()) && "event-stream".equals(t.getSubtype()))) return null;
        Object token = meta.get("progressToken");
        if (token instanceof String s && !s.isBlank() && s.length() <= 128 && s.chars().noneMatch(Character::isISOControl))
            return s;
        return token instanceof Integer || token instanceof Long ? token : null;
    }

    private void frame(HttpServletResponse response, Map<String, Object> body) throws IOException {
        response.getOutputStream().write(("data: " + json(body) + "\n\n").getBytes(UTF_8));
        response.flushBuffer();
    }
}
