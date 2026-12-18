package com.produs.review;

import com.fasterxml.jackson.core.JsonParser;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.DeserializationFeature;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.SerializationFeature;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HexFormat;
import java.util.List;
import java.util.Map;
import java.util.Set;

final class ReviewJson {
    private ReviewJson() {}

    static final int MAX_REFS = 32;
    static final int MAX_BODY = 32_768;
    private static final ObjectMapper JSON = new ObjectMapper()
            .enable(JsonParser.Feature.STRICT_DUPLICATE_DETECTION)
            .enable(DeserializationFeature.FAIL_ON_TRAILING_TOKENS)
            .enable(SerializationFeature.ORDER_MAP_ENTRIES_BY_KEYS);

    static String json(Object value) {
        try {
            return JSON.writeValueAsString(value);
        } catch (IOException ex) {
            throw new IllegalStateException("Review serialization failed");
        }
    }

    static Map<String, Object> object(byte[] bytes) {
        try {
            Map<String, Object> value = JSON.readValue(bytes, new TypeReference<>() {});
            if (value != null) return value;
        } catch (IOException ignored) {
            // Do not reflect raw input or Jackson diagnostics.
        }
        throw invalid();
    }

    static Map<String, Object> object(String value) {
        return object(value.getBytes(StandardCharsets.UTF_8));
    }

    static List<String> refs(String stored) {
        try {
            return JSON.readValue(stored, new TypeReference<>() {});
        } catch (IOException ex) {
            throw new IllegalStateException("Unreadable review scope");
        }
    }

    static String hash(String value) {
        return hash(value.getBytes(StandardCharsets.UTF_8));
    }

    static String hash(byte[] bytes) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(bytes));
        } catch (NoSuchAlgorithmException ex) {
            throw new IllegalStateException(ex);
        }
    }

    static void envelope(Map<String, Object> value, Set<String> fields) {
        if (!Integer.valueOf(1).equals(value.get("version")) || !fields.containsAll(value.keySet())) throw invalid();
    }

    static boolean validId(String id) {
        return id != null && id.matches("[A-Za-z0-9_][A-Za-z0-9_.:-]{0,127}");
    }

    static String id(Map<String, Object> value, String field) {
        if (!(value.get(field) instanceof String text) || !validId(text)) throw invalid();
        return text;
    }

    static String text(Map<String, Object> value, String field, int limit) {
        if (!(value.get(field) instanceof String text) || text.isBlank() || text.length() > limit) throw invalid();
        return text;
    }

    static int positive(Map<String, Object> value, String field) {
        if (!(value.get(field) instanceof Integer number) || number < 1) throw invalid();
        return number;
    }

    static List<String> evidence(Object value, List<String> approved) {
        if (!(value instanceof List<?> list) || list.size() > MAX_REFS
                || list.stream().anyMatch(item -> !(item instanceof String)) || !approved.containsAll(list)
                || list.stream().distinct().count() != list.size()) throw denied();
        return list.stream().map(String.class::cast).toList();
    }

    static ResponseStatusException invalid() {
        return new ResponseStatusException(HttpStatus.BAD_REQUEST, "Invalid review contract");
    }

    static ResponseStatusException denied() {
        return new ResponseStatusException(HttpStatus.FORBIDDEN, "Review not authorized");
    }

    static ResponseStatusException conflict() {
        return new ResponseStatusException(HttpStatus.CONFLICT, "Review conflict");
    }
}
