package com.produs.review;

import com.produs.entity.User;
import com.produs.review.ReviewGrants.Grant;
import lombok.RequiredArgsConstructor;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

import java.util.*;

import static com.produs.review.ReviewJson.*;

@RestController
@RequiredArgsConstructor
@RequestMapping("/api/scanner/reviews")
@ConditionalOnProperty(name = {"produs.review.enabled", "produs.review.owner-enabled"}, havingValue = "true")
class OwnerReviewController {
    private final OwnerReviewStore store;
    private final ReviewGrants grants;
    private final ReviewRuntimeClient runtime;
    private final ReviewGitHubLinks links;

    @GetMapping
    OwnerReviewStore.Options options(@AuthenticationPrincipal User owner, @RequestParam(required = false) UUID productId,
                                     @RequestParam(required = false) UUID repositoryId) {
        if (productId == null) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Choose a product first.");
        return store.options(owner, productId, repositoryId);
    }

    @PostMapping
    @ResponseStatus(HttpStatus.ACCEPTED)
    Map<String, Object> start(@AuthenticationPrincipal User owner, @RequestBody OwnerReviewStore.Selection request) {
        if (links.enabled() && owner != null && request.approveNativeCheckout() && request.approveReadOnlyReview()
                && request.evidenceIds() != null && request.evidenceIds().size() == 1) {
            var pin = grants.connectedSource(owner.getId(),request.productId(),request.scanId(),request.evidenceIds());
            if (!pin.digest().equals(request.approvedCodexSnapshot()) || !pin.revision().equals(request.approvedSourceRevision()))
                throw denied();
            links.prepare(owner.getId(),request.productId(),pin);
        }
        return startOrResume(owner, store.approve(owner, request));
    }

    private Map<String, Object> startOrResume(User owner, Grant grant) {
        if (grant.runId() != null) return read(owner, grant.grantRef());
        grants.requireCurrentMethod(grant);
        grants.verify(grant);
        grants.requireAdmission(grant.mode(), grant.plan());
        var summary = runtime.start(grant);
        String run = id(summary, "runId");
        return report(owner, store.bind(owner, grant.grantRef(), run), summary);
    }

    @GetMapping("/{ref}")
    Map<String, Object> read(@AuthenticationPrincipal User owner, @PathVariable String ref) {
        var read = store.read(owner, ref);
        if (read.local() != null) return read.local();
        var grant = read.poll();
        try {
            return report(owner, grant, runtime.status(grant.runId()));
        } catch (ResponseStatusException ex) {
            if (ex.getStatusCode() != HttpStatus.BAD_GATEWAY) throw ex;
            var local = store.report(owner, ref);
            local.put("offline", true);
            if ("cancelled".equals(local.get("outcome"))) local.put("stopUnconfirmed", true);
            return local;
        }
    }

    record Answer(int expectedRevision, String inputRequestId, String answer) {}
    record Cancel(int expectedRevision) {}

    @PostMapping("/{ref}/input")
    @ResponseStatus(HttpStatus.ACCEPTED)
    Map<String, Object> answer(@AuthenticationPrincipal User owner, @PathVariable String ref, @RequestBody Answer input) {
        var grant = store.owned(owner, ref);
        if (!validId(input.inputRequestId()) || input.expectedRevision() < 1 || input.answer() == null
                || input.answer().isBlank() || input.answer().length() > 4096) throw invalid();
        return report(owner, grant, runtime.input(grant.runId(), input.expectedRevision(), input.inputRequestId(), input.answer()));
    }

    @PostMapping("/{ref}/cancel")
    @ResponseStatus(HttpStatus.ACCEPTED)
    Map<String, Object> cancel(@AuthenticationPrincipal User owner, @PathVariable String ref, @RequestBody Cancel input) {
        var grant = store.owned(owner, ref);
        if (input.expectedRevision() < 1) throw invalid();
        return report(owner, grant, runtime.cancel(grant.runId(), input.expectedRevision()));
    }

    @PostMapping("/{ref}/recover")
    Map<String, Object> recover(@AuthenticationPrincipal User owner, @PathVariable String ref) {
        var grant = store.owned(owner, ref);
        if (grant.runId() == null) return startOrResume(owner, grant);
        // Read from the beginning: an out-of-order callback is not a contiguous replay cursor.
        String after = "";
        for (int page = 0; page < 8; page++) {
            var result = runtime.events(grant.runId(), after);
            if (!grant.runId().equals(result.get("runId")) || !(result.get("events") instanceof List<?> events))
                throw conflict();
            if (events.isEmpty()) break;
            String cursor = text(result, "cursor", 512);
            if (cursor.equals(after) || !(events.getLast() instanceof Map<?,?> last) || !cursor.equals(last.get("cursor")))
                throw conflict();
            store.replay(owner, ref, grant.runId(), events);
            if (events.size() < 32) break;
            after = cursor;
        }
        return read(owner, ref);
    }

    private Map<String, Object> report(User owner, Grant grant, Map<String, Object> summary) {
        if (!grant.runId().equals(summary.get("runId"))) throw conflict();
        var view = store.report(owner, grant.grantRef());
        view.put("revision", positive(summary, "revision"));
        view.put("status", id(summary, "status"));
        if (summary.get("deadline") instanceof Number deadline) view.put("deadline", deadline.longValue());
        if (summary.containsKey("inputRequestId")) {
            view.put("inputRequestId", id(summary, "inputRequestId"));
            if (summary.get("questions") instanceof List<?> questions)
                view.put("questions", questions.stream().filter(String.class::isInstance).limit(10).toList());
        }
        if (summary.containsKey("stop")) {
            view.put("stopping", true);
            view.put("cancelRequested", "CANCEL_REQUESTED".equals(summary.get("stop")));
        }
        if ("unconfirmed".equals(summary.get("remoteCancellation"))) view.put("stopUnconfirmed", true);
        if (summary.containsKey("outcome")) view.put("awaitingFinal", view.get("outcome") == null);
        if (summary.containsKey("missingSequence") || summary.containsKey("unresolvedCommand")
                || summary.get("deliveryFailures") instanceof Number n && n.intValue() > 0)
            view.put("delayed", true);
        return view;
    }
}
