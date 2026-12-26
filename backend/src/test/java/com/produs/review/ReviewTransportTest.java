package com.produs.review;

import com.produs.mcp.LoomAIMcpToolService;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;

import java.net.URI;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;

import static com.produs.review.ReviewJson.*;
import static java.nio.charset.StandardCharsets.UTF_8;
import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.*;

class ReviewTransportTest {
    @Test
    void signatureAgreesWithIndependentNodeCryptoVector() {
        String body = "{\"version\":1,\"text\":\"r\u00e9sum\u00e9\"}";
        assertThat(ReviewSignatures.sign(ReviewIntegrationTest.RUNTIME, "post", ReviewIntegrationTest.OUTPUT,
                "1797600000", "a-b_c12345678901", body.getBytes(UTF_8)))
                .isEqualTo("LBdwJe9xtNh2AS4vTcbSAPi99HNc_V_AYX_cHKriAzs");
        var receipt = Map.<String, Object>of("eventId", "event", "receiptId", "receipt", "disposition", "stored",
                "contiguousThrough", 1);
        assertThat(ReviewDelivery.receipt("event", receipt).receipt()).isEqualTo("receipt");
        assertThat(ReviewDelivery.receipt("other", receipt).receipt()).isNull();
    }

    @Test
    void credentialsAndFixedDestinationAreRequired() {
        var properties = new ReviewProperties();
        assertThat(properties.ready()).isFalse();
        properties.setEnabled(true);
        ReviewSchema.specialist(properties);
        properties.setBindingId("pilot");
        properties.setApplicationSubject("backend");
        properties.setRuntimeKeyId("runtime");
        properties.setWorkerKeyId("worker");
        properties.setRuntimeSecret(ReviewIntegrationTest.RUNTIME);
        properties.setWorkerSecret(ReviewIntegrationTest.WORKER);
        properties.setMcpKey(ReviewIntegrationTest.MCP);
        properties.setRuntimeOrigin(URI.create("https://runtime.invalid"));
        assertThat(properties.ready()).isTrue();
        properties.setWorkerSecret(properties.getRuntimeSecret());
        assertThat(properties.ready()).isFalse();
        properties.setWorkerSecret(ReviewIntegrationTest.WORKER);
        properties.setRuntimeOrigin(URI.create("https://runtime.invalid/extra?untrusted=true"));
        assertThat(properties.ready()).isFalse();
    }

    @Test
    void progressIsFlushedBeforeTheMatchingResultAndNeverEntersCommandArguments() throws Exception {
        var entered = new CountDownLatch(1);
        var release = new CountDownLatch(1);
        var commands = mock(ReviewCommands.class);
        var tools = mock(LoomAIMcpToolService.class);
        var config = new ReviewProperties();
        config.setProgressEnabled(true);
        var transport = new ReviewMcp(config, commands, tools);
        when(commands.execute(ReviewTool.STATUS, Map.of("commandId", "one"))).thenAnswer(invocation -> {
            entered.countDown();
            assertThat(release.await(5, TimeUnit.SECONDS)).isTrue();
            return Map.of("status", "running");
        });
        when(tools.toMcpResult(any())).thenReturn(Map.of("isError", false));
        var response = new MockHttpServletResponse();
        try (var executor = Executors.newSingleThreadExecutor()) {
            var call = executor.submit(() -> transport.handle(request("2025-11-25", "token-A"), response));
            try {
                assertThat(entered.await(5, TimeUnit.SECONDS)).isTrue();
                assertThat(response.isCommitted()).isTrue();
                assertThat(response.getContentAsString()).contains("notifications/progress", "token-A").doesNotContain("result");
                assertThat(call.isDone()).isFalse();
            } finally {
                release.countDown();
            }
            assertThat(call.get(5, TimeUnit.SECONDS)).isNull();
        }
        assertThat(response.getContentAsString()).containsOnlyOnce("token-A").containsOnlyOnce("\"result\"")
                .contains("\"id\":17");
        for (var req : List.of(request("2024-11-05", "token-B"), request("2025-06-18", List.of(2)))) {
            var fallback = new MockHttpServletResponse();
            assertThat(transport.handle(req, fallback).getBody()).containsKey("result");
            assertThat(fallback.getContentAsString()).isEmpty();
        }
    }

    private MockHttpServletRequest request(String version, Object token) {
        var http = new MockHttpServletRequest("POST", "/mcp");
        http.addHeader("MCP-Protocol-Version", version);
        http.addHeader("Accept", "application/json, text/event-stream");
        http.setContent(json(Map.of("jsonrpc", "2.0", "id", 17, "method", "tools/call",
                "params", Map.of("name", "produs.review.status", "_meta", Map.of("progressToken", token),
                        "arguments", Map.of("commandId", "one")))).getBytes(UTF_8));
        return http;
    }
}
