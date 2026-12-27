package com.produs.review;

import lombok.Getter;
import lombok.Setter;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.stereotype.Component;

import java.net.URI;
import java.util.*;

import static com.produs.review.ReviewJson.*;

@Getter
@Setter
@Component
@ConfigurationProperties("produs.engage")
class EngageProperties {
    private boolean enabled;
    private String origin;
    private String installationId;
    private String assignmentRevision;
    private UUID ownerId;
    private UUID productId;
    private UUID sourceId;
    private String revision;
    private Long privateRepositoryId;
    private List<String> managerScopes = List.of();

    String target(ReviewProperties config) {
        if (!enabled || !config.ownerReady() || !config.studioEnabled() || !validId(installationId)
                || !validId(assignmentRevision) || origin == null || !origin.matches("https://[A-Za-z0-9.-]+(:[0-9]{1,5})?")
                || URI.create(origin).getHost() == null || ownerId == null || productId == null || sourceId == null
                || privateRepositoryId != null && privateRepositoryId < 1
                || revision == null || !revision.matches("[a-f0-9]{40}") || managerScopes.isEmpty()
                || managerScopes.stream().noneMatch(s -> s.startsWith("specialist:"))
                || managerScopes.stream().anyMatch(s -> !s.equals("workflow:execute")
                    && !s.matches("(action|specialist):[A-Za-z0-9_.:@-]{1,180}"))) throw denied();
        var binding = List.of(config.authority(), config.getRuntimeOrigin().toString(), config.getIssuer(),
                config.getAudience(), config.admissionScope(ReviewProperties.Mode.SOURCE), origin, installationId,
                assignmentRevision, new TreeSet<>(managerScopes), ownerId, productId, sourceId, revision);
        return hash(json(privateRepositoryId == null ? binding : List.of(binding,"private-github",privateRepositoryId)));
    }
}
