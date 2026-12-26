package com.produs.review;

import com.produs.scanner.GitHubAppTokenService;
import javax.crypto.Cipher;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.SecretKeySpec;
import java.nio.ByteBuffer;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.SecureRandom;
import java.util.Base64;
import java.util.Map;
import java.util.UUID;

import static com.produs.review.ReviewJson.*;
import static java.nio.charset.StandardCharsets.UTF_8;

/** Mounted only on the owner API. The worker never has a GitHub user or App credential. */
final class ReviewGitHubApp {
    private final String signingKey;
    private final SecretKeySpec key;
    final String client;
    final String secret;
    final String slug;
    final String callback;
    final long id;

    static ReviewGitHubApp load(Path path) {
        try {
            return new ReviewGitHubApp(object(Files.readAllBytes(path)));
        } catch (Exception ex) {
            throw new IllegalStateException("Invalid GitHub App configuration");
        }
    }

    ReviewGitHubApp(Map<String, Object> data) {
        id = Long.parseLong(String.valueOf(data.get("appId")));
        client = text(data,"clientId",100);
        secret = text(data,"clientSecret",512);
        slug = text(data,"slug",100);
        callback = text(data,"callback",300);
        signingKey = text(data,"privateKey",16384);
        byte[] bytes = Base64.getDecoder().decode(text(data,"encryptionKey",64));
        if (bytes.length != 32 || id < 1 || !client.matches("[a-zA-Z0-9_-]+") ||
                !slug.matches("[a-z0-9-]+") || !callback.matches("https://[a-zA-Z0-9.-]+/github/callback")) throw invalid();
        key = new SecretKeySpec(bytes,"AES");
    }

    String jwt() {
        try {
            return GitHubAppTokenService.signAppJwt(String.valueOf(id), signingKey);
        } catch (Exception e) {
            throw denied();
        }
    }

    String seal(String plaintext, UUID owner, UUID product, UUID link) {
        var nonce = new byte[12];
        new SecureRandom().nextBytes(nonce);
        var encrypted = crypt(Cipher.ENCRYPT_MODE, nonce, plaintext.getBytes(UTF_8), owner, product, link);
        return Base64.getEncoder().encodeToString(ByteBuffer.allocate(12 + encrypted.length).put(nonce).put(encrypted).array());
    }

    String open(String sealed, UUID owner, UUID product, UUID link) {
        try {
            ByteBuffer bytes = ByteBuffer.wrap(Base64.getDecoder().decode(sealed));
            var nonce = new byte[12];
            bytes.get(nonce);
            var payload = new byte[bytes.remaining()];
            bytes.get(payload);
            return new String(crypt(Cipher.DECRYPT_MODE, nonce, payload, owner, product, link), UTF_8);
        } catch (RuntimeException badData) {
            throw denied();
        }
    }

    private byte[] crypt(int mode, byte[] nonce, byte[] data, UUID owner, UUID product, UUID link) {
        try {
            var cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(mode, key, new GCMParameterSpec(128, nonce));
            cipher.updateAAD((client + ":" + owner + ":" + product + ":" + link).getBytes(UTF_8));
            return cipher.doFinal(data);
        } catch (Exception ex) {
            throw denied();
        }
    }
}
