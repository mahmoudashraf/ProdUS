package com.produs.review;

import lombok.Getter;
import lombok.Setter;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.stereotype.Component;

import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;

@Getter
@Setter
@Component
@ConfigurationProperties("produs.review")
public class ReviewProperties {
    private boolean enabled;
    private boolean startsEnabled;
    private boolean ownerEnabled;
    private String backendApiKey;
    private String assertionSigningKey;
    private String issuer;
    private String audience;
    private String tenantId;
    private String customerId;
    private String deploymentId;
    private String connectionId;
    private String specialist;
    private boolean progressEnabled;
    private boolean workerEnabled;
    private boolean deliveryEnabled;
    private String bindingId;
    private String applicationSubject;
    private String mcpKey;
    private String runtimeKeyId;
    private String runtimeSecret;
    private String workerKeyId;
    private String workerSecret;
    private URI runtimeOrigin;

    @Value("${produs.mcp.api-key:}")
    private String ordinaryKey;

    boolean bound() {
        return ReviewJson.validId(bindingId) && applicationSubject != null && !applicationSubject.isBlank()
                && applicationSubject.length() <= 255;
    }

    // This pilot has one dedicated connection and one issuer per direction, never a shared catalog key.
    boolean ready() {
        return enabled && bound() && ReviewJson.validId(runtimeKeyId) && ReviewJson.validId(workerKeyId)
                && !runtimeKeyId.equals(workerKeyId) && secret(mcpKey) && secret(runtimeSecret) && secret(workerSecret)
                && !mcpKey.equals(runtimeSecret) && !mcpKey.equals(workerSecret) && !runtimeSecret.equals(workerSecret)
                && runtimeOrigin != null && "https".equals(runtimeOrigin.getScheme()) && runtimeOrigin.getHost() != null
                && runtimeOrigin.getRawUserInfo() == null && runtimeOrigin.getRawQuery() == null
                && runtimeOrigin.getRawFragment() == null && runtimeOrigin.getRawPath().isEmpty();
    }

    private boolean secret(String value) {
        return value != null && !value.isBlank() && value.equals(value.strip()) && value.length() >= 32
                && !value.equals(ordinaryKey == null ? "" : ordinaryKey.strip());
    }

    public boolean ownerReady() {
        return ownerEnabled && ready() && backendSecret(backendApiKey) && backendSecret(assertionSigningKey)
                && !backendApiKey.equals(assertionSigningKey)
                && ReviewJson.validId(tenantId) && ReviewJson.validId(customerId) && ReviewJson.validId(deploymentId)
                && ReviewJson.validId(connectionId) && issuer != null && !issuer.isBlank()
                && audience != null && !audience.isBlank() && specialist != null
                && specialist.matches("[A-Za-z0-9_.:-]{1,128}@[0-9]{1,10}");
    }

    private boolean backendSecret(String value) {
        return secret(value) && value.matches("[!-~]{32,512}") && !value.equals(mcpKey)
                && !value.equals(workerSecret) && !value.equals(runtimeSecret);
    }

    public boolean reviewConnection(String key) {
        return ready() && key != null && MessageDigest.isEqual(mcpKey.getBytes(StandardCharsets.UTF_8),
                key.getBytes(StandardCharsets.UTF_8));
    }

    URI eventUri() {
        return runtimeOrigin.resolve("/api/worker-runs/v1/bindings/" + bindingId + "/events");
    }
}
