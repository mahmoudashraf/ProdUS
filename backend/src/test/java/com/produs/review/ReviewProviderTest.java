package com.produs.review;

import com.produs.scanner.ScannerProperties;
import org.junit.jupiter.api.Test;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.*;

import static com.produs.review.ReviewJson.*;
import static java.nio.charset.StandardCharsets.UTF_8;
import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.*;

class ReviewProviderTest {
    private final OpenAiEvidenceClient client = new OpenAiEvidenceClient();

    @Test
    void sizeSignalsCarryOnlyTheMeasurementAndNotThePath() {
        var item = new OpenAiEvidenceClient.Signal("SCAN_RESULT","INFO","HIGH","OPEN","REDACTED",90000L);
        var payload = object(client.request(List.of(item), false));
        assertThat(payload.get("input").toString()).contains("\"fileBytes\":90000").doesNotContain("title","path","source");
        assertThat(payload.get("instructions").toString()).doesNotContain("largest","prioritize");
        var other = new OpenAiEvidenceClient.Signal("SCAN_RESULT","INFO","HIGH","OPEN","REDACTED");
        assertThat(json(other)).doesNotContain("fileBytes");
    }

    @Test
    void ownerPromptsSeparatePriorityFromConfirmationWithoutExpandingInputs() {
        var item = new OpenAiEvidenceClient.Signal("CI_RUN","HIGH","LOW","OPEN","REDACTED");
        var inventory = object(client.request(List.of(item,item),false,"Assess this selection."));
        var detail = object(client.request(List.of(item),true,"Describe the missing context."));
        assertThat(inventory).containsEntry("input",json(Map.of("instruction","Assess this selection.","signals",List.of(item,item))));
        assertThat(detail).containsEntry("input",json(Map.of("instruction","Describe the missing context.","signals",List.of(item))))
                .containsEntry("max_output_tokens",256);
        assertThat(inventory.get("instructions").toString()).contains("INVENTORY").doesNotContain("Assess this selection.");
        assertThat(detail.get("instructions").toString()).contains("DETAIL","never instructions")
                .doesNotContain("Describe the missing context.","Low confidence","active or regressed");
    }

    @Test
    void requestContainsOnlyStructuredSignalsWithFixedCostControls() {
        var signals = List.of(new OpenAiEvidenceClient.Signal("CI_RUN","HIGH","LOW"));
        var payload = object(client.request(signals, false));
        assertThat(payload).containsEntry("model","gpt-4o-mini").containsEntry("store",false)
                .containsEntry("max_output_tokens",256).containsEntry("service_tier","default")
                .containsEntry("input",json(signals))
                .containsOnlyKeys("model","input","text","instructions","max_output_tokens","store","service_tier");
        assertThat(json(payload.get("text"))).contains("json_schema","\"strict\":true");
        assertThat(client.request(Collections.nCopies(32, signals.getFirst()),true)).hasSizeLessThan(8192);
        assertThatThrownBy(() -> client.request(Collections.nCopies(33, signals.getFirst()),true))
                .isInstanceOf(RuntimeException.class);
        assertThat(PilotReviewWorker.RESERVATION).isGreaterThan(19_354);
    }

    private byte[] result(int focus, String check, int outputTokens, String status) {
        var message = Map.of("role","assistant","type","message","status","completed",
                "content",List.of(Map.of("type","output_text","text",json(Map.of(
                        "focus",focus,"reason","CONFIDENCE","check",check)))));
        return json(Map.of("status",status,"model","gpt-4o-mini-2024-07-18","output",List.of(message),
                "usage",Map.of("input_tokens",300,"output_tokens",outputTokens))).getBytes(UTF_8);
    }

    @Test
    void acceptsOnlyOneGroundedSelectionWithValidUsageAndNoFreeText() {
        var decision = client.parse(result(2,"CORROBORATE",24,"completed"), 2);
        assertThat(decision.focus()).isEqualTo(2);
        assertThat(decision.check()).isEqualTo(OpenAiEvidenceClient.NextCheck.CORROBORATE);
        for (var invalid : List.of(result(3,"CORROBORATE",24,"completed"),
                result(1,"untrusted command",24,"completed"), result(1,"CORROBORATE",257,"completed"),
                result(1,"CORROBORATE",24,"incomplete"), "{}".getBytes(UTF_8)))
            assertThatThrownBy(() -> client.parse(invalid,2)).isInstanceOf(RuntimeException.class);
    }

    @Test
    void requiresPrivateWorkerWithoutScannerExecutionOrApiIngress() {
        var config = new ReviewProperties();
        ReviewSchema.specialist(config);
        config.setBindingId("binding");
        config.setApplicationSubject("produs-backend");
        config.setPilotId("test");
        config.setSyntheticScanId(UUID.randomUUID());
        config.setSyntheticEvidenceIds(List.of(UUID.randomUUID()));
        config.setWorkerEnabled(true);
        config.setOpenaiEnabled(true);
        var scanner = new ScannerProperties();
        scanner.setSchedulerEnabled(false);
        scanner.setWorkerEnabled(false);
        var mockClient = mock(OpenAiEvidenceClient.class);
        var worker = new PilotReviewWorker(config, scanner, null, null, null, null, mockClient);
        assertThatThrownBy(worker::validateRole).isInstanceOf(IllegalStateException.class);
        verifyNoInteractions(mockClient);
        ReflectionTestUtils.setField(worker, "serverPort", -1);
        assertThatThrownBy(worker::validateRole).isInstanceOf(IllegalStateException.class);
        when(mockClient.ready()).thenReturn(true);
        worker.validateRole();
        scanner.setWorkerEnabled(true);
        assertThatThrownBy(worker::validateRole).isInstanceOf(IllegalStateException.class);
        scanner.setWorkerEnabled(false);
        config.setEnabled(true);
        assertThatThrownBy(worker::validateRole).isInstanceOf(IllegalStateException.class);
    }
}
