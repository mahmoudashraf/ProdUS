package com.produs.review;

import com.produs.entity.User;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import lombok.RequiredArgsConstructor;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.http.*;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

import java.io.IOException;
import java.util.*;

import static com.produs.review.ReviewJson.*;

@RestController
@RequestMapping("/api/engage")
@RequiredArgsConstructor
@ConditionalOnProperty(name="produs.engage.enabled",havingValue="true")
class EngageController {
    private static final String ROOM = "/conversations/{conversationId}";
    private static final String APPROVAL = ROOM + "/specialist-approvals";
    private final EngageSessions sessions;
    private final EngageProperties settings;
    private final EngageApprovals approvals;
    private final EngageMessages messages;
    private final EngageHistory history;

    @GetMapping("/history")
    Map<String,Object> history(@RequestAttribute("engageId") String id) {
        return history.read(id);
    }

    private Map<String,Object> body(HttpServletRequest request) throws IOException {
        byte[] bytes = request.getInputStream().readNBytes(MAX_BODY + 1);
        if (bytes.length > MAX_BODY) throw invalid();
        return object(bytes);
    }

    private String room(HttpServletRequest request, String id) {
        if (!id.equals(request.getAttribute("engageId"))) throw denied();
        return id;
    }

    private String key(HttpServletRequest request) {
        var keys = Collections.list(request.getHeaders("Idempotency-Key"));
        if (keys.size() != 1) throw invalid();
        return keys.getFirst();
    }

    @PostMapping("/session")
    void session(@AuthenticationPrincipal User owner, HttpServletRequest req, HttpServletResponse res) throws IOException {
        if (!body(req).isEmpty()) throw invalid();
        sessions.open(owner, req, res);
    }

    @PostMapping("/logout")
    void close(@RequestAttribute("engageId") String id, HttpServletResponse res) {
        sessions.close(id,res);
    }

    @PostMapping("/bootstrap")
    Map<String,Object> bootstrap(HttpServletRequest req) throws IOException {
        var input = body(req);
        if (!input.isEmpty() && (!input.keySet().equals(Set.of("schemaVersion","installationId","assignmentRevision","browserSessionId"))
                || !"loomai-workspace-private-adapter-request-v1".equals(input.get("schemaVersion"))
                || !settings.getInstallationId().equals(input.get("installationId"))
                || !settings.getAssignmentRevision().equals(input.get("assignmentRevision"))
                || !(input.get("browserSessionId") instanceof String browser) || browser.isBlank() || browser.length()>256))
            throw denied();
        return Map.of("schemaVersion","loomai-workspace-private-adapter-v1","chatBaseUrl",settings.getOrigin(),
                "productId",settings.getProductId(),
                "fetchCredentials","include","features",Map.of("conversations",false,"specialistConversations",true),
                "defaultHeaders",Map.of("X-CSRF-Token",req.getAttribute("engageCsrf")),
                "routes",Map.of("conversationsUrl","/api/engage/conversations",
                        "conversationMessageUrlTemplate","/api/engage" + ROOM + "/messages"));
    }

    @PostMapping("/conversations")
    Map<String,Object> conversations(@RequestAttribute("engageId") String id, HttpServletRequest req) throws IOException {
        if (!body(req).isEmpty()) throw invalid();
        return messages.restore(id);
    }

    @PostMapping(APPROVAL)
    Map<String,Object> request(@PathVariable String conversationId, HttpServletRequest req) throws IOException {
        var input = body(req);
        if (input.size() != 1) throw invalid();
        return approvals.request(room(req,conversationId), EngageMessages.query(input));
    }

    @PostMapping(APPROVAL + "/status")
    Map<String,Object> status(@PathVariable String conversationId, HttpServletRequest req) throws IOException {
        var input = body(req);
        if (input.size() != 1) throw invalid();
        return approvals.status(room(req,conversationId),id(input,"approvalHandle"));
    }

    @GetMapping(APPROVAL + "/review")
    Map<String,Object> review(@AuthenticationPrincipal User owner, @PathVariable String conversationId, HttpServletRequest req) {
        return approvals.preview(owner,room(req,conversationId));
    }

    @PostMapping(APPROVAL + "/decision")
    Map<String,Object> decision(@PathVariable String conversationId, HttpServletRequest req) throws IOException {
        return approvals.decide(room(req,conversationId),body(req));
    }

    @PostMapping(ROOM + "/messages")
    @ResponseStatus(HttpStatus.ACCEPTED)
    Map<String,Object> send(@AuthenticationPrincipal User owner, @PathVariable String conversationId, HttpServletRequest req)
            throws IOException {
        return messages.dispatch(owner,room(req,conversationId),null,key(req),body(req));
    }

    @GetMapping(ROOM + "/work/{workId}")
    Map<String,Object> poll(@PathVariable String conversationId,@PathVariable String workId,HttpServletRequest req) {
        return messages.poll(room(req,conversationId),workId);
    }

    @PostMapping(ROOM + "/work/{workId}/control")
    Map<String,Object> control(@AuthenticationPrincipal User owner, @PathVariable String conversationId,
                               @PathVariable String workId, HttpServletRequest req) throws IOException {
        return messages.dispatch(owner,room(req,conversationId),workId,key(req),body(req));
    }

    @ExceptionHandler(ResponseStatusException.class)
    ResponseEntity<Void> rejected(ResponseStatusException error) {
        return ResponseEntity.status(error.getStatusCode()).build();
    }

    @ExceptionHandler(Exception.class)
    ResponseEntity<Void> unavailable() {
        return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE).build();
    }
}
