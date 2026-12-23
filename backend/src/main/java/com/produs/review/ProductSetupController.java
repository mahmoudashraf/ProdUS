package com.produs.review;

import com.produs.entity.User;
import lombok.RequiredArgsConstructor;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import java.util.Map;
import java.util.UUID;

import static com.produs.review.ReviewJson.denied;

@RestController
@RequestMapping("/api/products/setup")
@RequiredArgsConstructor
class ProductSetupController {
    private final ProductRepositorySetup setup;

    private static UUID owner(User user) {
        if (user==null || user.getId()==null || user.getRole()!=User.UserRole.PRODUCT_OWNER) throw denied();
        return user.getId();
    }

    @PostMapping
    ProductRepositorySetup.Setup begin(@AuthenticationPrincipal User user) {
        return setup.begin(owner(user));
    }

    @GetMapping("/github/status")
    ReviewGitHubLinks.Status status(@AuthenticationPrincipal User user,@RequestParam UUID productId) {
        return setup.status(owner(user),productId);
    }

    @PostMapping("/github/start")
    ReviewGitHubLinks.Start start(@AuthenticationPrincipal User user,@RequestBody ReviewGitHubController.Start input) {
        return setup.start(owner(user),input.productId(),input.challenge());
    }

    @PostMapping("/github/finish")
    void finish(@AuthenticationPrincipal User user,@RequestBody ReviewGitHubController.Finish input) {
        setup.finish(owner(user),input.productId(),input.code(),input.state(),input.verifier());
    }

    @PostMapping("/github/disconnect")
    Map<String,Boolean> disconnect(@AuthenticationPrincipal User user,@RequestBody ReviewGitHubController.Disconnect input) {
        return Map.of("revoked",setup.disconnect(owner(user),input.productId()));
    }

    @PostMapping("/verify")
    ProductRepositorySetup.Preview verify(@AuthenticationPrincipal User user,
                                         @RequestBody ConnectedRepositoryController.Connect input) {
        return setup.verify(owner(user),input.productId(),input.url(),input.branch(),
                Boolean.TRUE.equals(input.privateAccess()),Boolean.TRUE.equals(input.authorized()));
    }
}
