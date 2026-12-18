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

    public boolean reviewConnection(String key) {
        return ready() && key != null && MessageDigest.isEqual(mcpKey.getBytes(StandardCharsets.UTF_8),
                key.getBytes(StandardCharsets.UTF_8));
    }

    URI eventUri() {
        return runtimeOrigin.resolve("/api/worker-runs/v1/bindings/" + bindingId + "/events");
    }
}
