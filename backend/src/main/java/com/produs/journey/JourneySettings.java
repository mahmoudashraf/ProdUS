package com.produs.journey;

import lombok.Getter;
import lombok.Setter;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.stereotype.Component;
import java.net.URI;

@Getter @Setter @Component
@ConfigurationProperties("produs.journey")
public class JourneySettings {
    private boolean enabled, drafts, execution, help, recommendations, reassessment, assessment;
    private URI origin;
    private String apiKey, signingKey, subject, issuer, audience, tenantId, deploymentId, customerId, release, taskHash;
    private int maxDailyStarts;
    private int timeoutSeconds=65;
}
