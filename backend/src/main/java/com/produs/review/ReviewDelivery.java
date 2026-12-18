package com.produs.review;

import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

import javax.net.ssl.HttpsURLConnection;
import java.io.IOException;
import java.time.ZonedDateTime;
import java.time.format.DateTimeFormatter;
import java.time.format.DateTimeParseException;
import java.util.Map;
import java.util.Set;

import static com.produs.review.ReviewJson.*;

@Component
@RequiredArgsConstructor
class ReviewDelivery {
    private final ReviewProperties config;
    private final ReviewSignatures signatures;

    record Result(String receipt, boolean retryable, long retryAfter) {}

    Result post(String eventId, byte[] body) {
        try {
            var http = (HttpsURLConnection) config.eventUri().toURL().openConnection();
            try {
                http.setInstanceFollowRedirects(false);
                http.setConnectTimeout(3000);
                http.setReadTimeout(5000);
                http.setRequestMethod("POST");
                http.setDoOutput(true);
                http.setFixedLengthStreamingMode(body.length);
                http.setRequestProperty("Content-Type", "application/json");
                signatures.signEvent(body).forEach(http::setRequestProperty);
                try (var stream = http.getOutputStream()) {
                    stream.write(body);
                }
                int status = http.getResponseCode();
                if (status != 202) return new Result(null, status == 429 || status >= 500 || status == 408,
                        retryAfter(http.getHeaderField("Retry-After")));
                try (var input = http.getInputStream()) {
                    byte[] response = input.readNBytes(8193);
                    if (response.length > 8192) return new Result(null, false, 0);
                    return receipt(eventId, object(response));
                }
            } finally {
                http.disconnect();
            }
        } catch (IOException transientError) {
            return new Result(null, true, 0);
        } catch (org.springframework.web.server.ResponseStatusException malformed) {
            return new Result(null, false, 0);
        }
    }

    static Result receipt(String eventId, Map<String, Object> body) {
        if (!eventId.equals(body.get("eventId")) || !(body.get("receiptId") instanceof String receiptId)
                || !validId(receiptId) || !(body.get("contiguousThrough") instanceof Integer n) || n < 0
                || !(body.get("disposition") instanceof String disposition)
                || !Set.of("stored", "buffered", "duplicate", "late").contains(disposition))
            return new Result(null, false, 0);
        return new Result(receiptId, false, 0);
    }

    private long retryAfter(String value) {
        if (value == null) return 0;
        if (value.matches("[0-9]{1,10}")) return System.currentTimeMillis() + 1000 * Long.parseLong(value);
        try {
            return ZonedDateTime.parse(value, DateTimeFormatter.RFC_1123_DATE_TIME).toInstant().toEpochMilli();
        } catch (DateTimeParseException invalid) {
            return 0;
        }
    }
}
