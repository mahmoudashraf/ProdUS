package com.produs.review;

import com.produs.entity.User;
import lombok.RequiredArgsConstructor;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

import java.util.Map;
import java.util.UUID;

@RestController
@RequiredArgsConstructor
@ConditionalOnProperty(name = {"produs.review.enabled", "produs.review.owner-enabled"}, havingValue = "true")
class RepositoryScanController {
    private final RepositoryScanService scans;

    @PostMapping(value = "/api/scanner/reviews/repositories/{id}/scan", consumes = "application/json")
    RepositoryScanService.Result scan(@AuthenticationPrincipal User owner, @PathVariable UUID id,
                                      @RequestBody Map<String, UUID> request) {
        if (request.size() != 1 || request.get("productId") == null) throw ReviewJson.invalid();
        return scans.scan(owner, request.get("productId"), id);
    }
}
