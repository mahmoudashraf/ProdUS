package com.produs.review;

import com.produs.entity.User;
import jakarta.servlet.http.HttpServletRequest;
import lombok.RequiredArgsConstructor;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import java.io.IOException;
import java.util.Map;

@RestController
@RequiredArgsConstructor
@ConditionalOnProperty(name = "produs.review.enabled", havingValue = "true")
class ReviewController {
    static final String BASE = "/api/loomai/worker-runs/v1/bindings/";
    private static final String OWNER = "/api/scanner/review-grants";
    private final ReviewGrants grants;
    private final ReviewSignatures signatures;
    private final ReviewOutputs outputs;
    private final ReviewOutcomeInbox outcomes;

    @PostMapping(OWNER)
    Map<String, Object> approve(@AuthenticationPrincipal User owner, @RequestBody ReviewGrants.Approval approval) {
        return grants.issue(owner, approval);
    }

    @DeleteMapping(OWNER + "/{ref}")
    void revoke(@AuthenticationPrincipal User owner, @PathVariable String ref) {
        grants.revoke(owner, ref);
    }

    @GetMapping(OWNER + "/{ref}")
    Map<String, Object> read(@AuthenticationPrincipal User owner, @PathVariable String ref,
                             @RequestParam(defaultValue = "0") int after) {
        return grants.read(owner, ref, after);
    }

    @PostMapping(BASE + "{bindingId}/authorize")
    Map<String, Object> authorize(@PathVariable String bindingId, HttpServletRequest request) throws IOException {
        return outputs.authorize(signatures.verify(request, bindingId, "authorize"));
    }

    @PostMapping(BASE + "{bindingId}/events")
    ResponseEntity<Map<String, Object>> events(@PathVariable String bindingId, HttpServletRequest request) throws IOException {
        var body=signatures.authenticated(request,bindingId,"events");
        return ResponseEntity.accepted().body(body.payload().containsKey("scope")
                ? outcomes.receive(body) : outputs.receive(body.payload()));
    }
}
