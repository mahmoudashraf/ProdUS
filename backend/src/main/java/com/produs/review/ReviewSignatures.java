package com.produs.review;

import jakarta.servlet.http.HttpServletRequest;
import lombok.RequiredArgsConstructor;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import org.springframework.web.server.ResponseStatusException;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.io.IOException;
import java.security.GeneralSecurityException;
import java.security.MessageDigest;
import java.time.Instant;
import java.util.Base64;
import java.util.Collections;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;

import static com.produs.review.ReviewJson.*;
import static java.nio.charset.StandardCharsets.UTF_8;

@Component
@RequiredArgsConstructor
class ReviewSignatures {
    static final String KEY = "X-LoomAI-Key-Id";
    static final String TIMESTAMP = "X-LoomAI-Timestamp";
    static final String NONCE = "X-LoomAI-Nonce";
    static final String SIGNATURE = "X-LoomAI-Signature";
    private static final long SKEW_SECONDS = 300;
    private final ReviewProperties config;
    private final JdbcTemplate db;

    Map<String, String> signEvent(byte[] body) {
        String timestamp = Long.toString(Instant.now().getEpochSecond());
        String nonce = UUID.randomUUID().toString();
        return Map.of(KEY, config.getWorkerKeyId(), TIMESTAMP, timestamp, NONCE, nonce,
                SIGNATURE, sign(config.getWorkerSecret(), "POST", config.eventUri().getRawPath(), timestamp, nonce, body));
    }

    static String sign(String secret, String method, String path, String timestamp, String nonce, byte[] body) {
        String input = String.join("\n", method.toUpperCase(Locale.ROOT), path, timestamp, nonce, hash(body));
        return hmac(secret, input);
    }

    static String hmac(String secret, String input) {
        try {
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(new SecretKeySpec(secret.getBytes(UTF_8), "HmacSHA256"));
            return Base64.getUrlEncoder().withoutPadding().encodeToString(mac.doFinal(input.getBytes(UTF_8)));
        } catch (GeneralSecurityException ex) {
            throw new IllegalStateException("Signing unavailable");
        }
    }

    Map<String, Object> verify(HttpServletRequest request, String binding, String action) throws IOException {
        return authenticated(request,binding,action).payload();
    }

    record Verified(Map<String,Object> payload, String digest) {}

    Verified authenticated(HttpServletRequest request, String binding, String action) throws IOException {
        String path = request.getRequestURI();
        if (!config.ready() || !binding.equals(config.getBindingId()) || request.getQueryString() != null
                || !path.equals(ReviewController.BASE + binding + "/" + action)
                || !config.getRuntimeKeyId().equals(single(request, KEY))) throw unauthorized();
        String timestamp = single(request, TIMESTAMP);
        String nonce = single(request, NONCE);
        String signature = single(request, SIGNATURE);
        long now = Instant.now().getEpochSecond();
        if (!timestamp.matches("[0-9]{10}") || Math.abs(now - Long.parseLong(timestamp)) > SKEW_SECONDS
                || !nonce.matches("[A-Za-z0-9_-]{16,128}") || !signature.matches("[A-Za-z0-9_-]{43}")) throw unauthorized();
        byte[] body = request.getInputStream().readNBytes(MAX_BODY + 1);
        if (body.length > MAX_BODY) throw new ResponseStatusException(HttpStatus.PAYLOAD_TOO_LARGE);
        String expected = sign(config.getRuntimeSecret(), request.getMethod(), path, timestamp, nonce, body);
        if (!MessageDigest.isEqual(expected.getBytes(UTF_8), signature.getBytes(UTF_8))) throw unauthorized();

        // Consume the nonce independently before processing, even when authorization or output validation fails.
        try {
            db.update("insert into review_nonces(nonce_hash,expires_at) values(?,?)",
                    hash(config.getRuntimeKeyId() + "\n" + nonce), Long.parseLong(timestamp) + SKEW_SECONDS);
        } catch (DuplicateKeyException duplicate) {
            throw unauthorized();
        }
        return new Verified(object(body),"sha256:"+hash(body));
    }

    private String single(HttpServletRequest request, String name) {
        var values = Collections.list(request.getHeaders(name));
        if (values.size() != 1) throw unauthorized();
        return values.getFirst();
    }

    private ResponseStatusException unauthorized() {
        return new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Invalid review signature");
    }
}
