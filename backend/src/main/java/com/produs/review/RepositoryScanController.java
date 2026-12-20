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
    private final ConnectedRepositories repositories;
    private final ReviewGitHubLinks links;

    @PostMapping(value = "/api/scanner/reviews/repositories/{id}/scan", consumes = "application/json")
    RepositoryScanService.Result scan(@AuthenticationPrincipal User owner, @PathVariable UUID id,
                                      @RequestBody Map<String, UUID> request) {
        if (request.size() != 1 || request.get("productId") == null) throw ReviewJson.invalid();
        if (links.enabled() && owner != null && owner.getRole() == User.UserRole.PRODUCT_OWNER) {
            UUID product = request.get("productId");
            links.prepare(owner.getId(),product,repositories.require(owner.getId(),product,id));
        }
        return scans.scan(owner, request.get("productId"), id);
    }
}
