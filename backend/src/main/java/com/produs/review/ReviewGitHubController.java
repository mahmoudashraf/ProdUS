package com.produs.review;

import com.produs.entity.User;
import lombok.RequiredArgsConstructor;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import java.util.Map;
import java.util.UUID;

import static com.produs.review.ReviewJson.denied;

@RestController
@RequiredArgsConstructor
@RequestMapping("/api/scanner/reviews/repositories/github")
@ConditionalOnProperty(name = {"produs.review.enabled","produs.review.owner-enabled"}, havingValue = "true")
class ReviewGitHubController {
    private final ReviewGitHubLinks links;
    record Start(UUID productId, String challenge) {}
    record Finish(UUID productId, String code, String state, String verifier) {
        @Override public String toString() { return "GitHub callback"; }
    }
    record Disconnect(UUID productId) {}

    private static UUID owner(User user) {
        if (user == null || user.getId() == null || user.getRole() != User.UserRole.PRODUCT_OWNER) throw denied();
        return user.getId();
    }

    @GetMapping("/status")
    ReviewGitHubLinks.Status status(@AuthenticationPrincipal User user, @RequestParam UUID productId) {
        return links.status(owner(user),productId);
    }

    @PostMapping("/start")
    ReviewGitHubLinks.Start start(@AuthenticationPrincipal User user, @RequestBody Start input) {
        return links.start(owner(user),input.productId(),input.challenge());
    }

    @PostMapping("/finish")
    void finish(@AuthenticationPrincipal User user, @RequestBody Finish input) {
        links.finish(owner(user),input.productId(),input.code(),input.state(),input.verifier());
    }

    @PostMapping("/disconnect")
    Map<String,Boolean> disconnect(@AuthenticationPrincipal User user, @RequestBody Disconnect input) {
        return Map.of("revoked",links.disconnect(owner(user),input.productId()));
    }
}
