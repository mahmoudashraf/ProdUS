package com.produs.review;

import com.produs.entity.User;
import lombok.RequiredArgsConstructor;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import java.util.UUID;

import static com.produs.review.ReviewJson.denied;

@RestController
@RequiredArgsConstructor
@RequestMapping("/api/scanner/reviews/repositories")
@ConditionalOnProperty(name = {"produs.review.enabled", "produs.review.owner-enabled"}, havingValue = "true")
class ConnectedRepositoryController {
    private final ConnectedRepositories connections;
    private final ReviewGitHubLinks links;

    record Connect(UUID productId, String url, String branch, Object authorized, Object privateAccess) {}

    @GetMapping
    ConnectedRepositories.Listing list(@AuthenticationPrincipal User owner, @RequestParam UUID productId) {
        return connections.list(ownerId(owner), productId);
    }

    @PostMapping
    ConnectedRepositories.Repository connect(@AuthenticationPrincipal User owner, @RequestBody Connect request) {
        if (Boolean.TRUE.equals(request.privateAccess()) && Boolean.TRUE.equals(request.authorized())) {
            var target = ConnectedGitHub.Target.parse(request.url(),request.branch());
            links.renew(ownerId(owner),request.productId(),target.name(),null);
        }
        return connections.connect(ownerId(owner), request.productId(), request.url(), request.branch(),
                Boolean.TRUE.equals(request.authorized()), Boolean.TRUE.equals(request.privateAccess()));
    }

    private static UUID ownerId(User owner) {
        if (owner == null || owner.getId() == null) throw denied();
        return owner.getId();
    }
}
