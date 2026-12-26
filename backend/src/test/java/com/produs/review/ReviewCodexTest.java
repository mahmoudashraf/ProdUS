package com.produs.review;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.web.server.ResponseStatusException;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.*;

import static com.produs.review.ReviewJson.*;
import static java.nio.charset.StandardCharsets.UTF_8;
import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.*;

class ReviewCodexTest {
    @Test
    void readsOneCompletedMessageWithoutForwardingReasoningOrPermittingTools() {
        var metadata = Map.of("type","reasoning","summary",List.of("not part of the answer"));
        var answer = Map.of("type","message","role","assistant","status","completed",
                "content",List.of(Map.of("type","output_text","text","{\"page\":3}")));
        var response = new HashMap<String,Object>(Map.of("model",CodexReadiness.MODEL,"status","completed",
                "usage",Map.of("input_tokens",128,"output_tokens",40),"output",List.of(metadata,answer)));
        assertThat(CodexReadiness.output(json(response).getBytes(UTF_8),128,40))
                .isEqualTo(new CodexReadiness.Answer("{\"page\":3}",128,40));
        assertThatThrownBy(() -> CodexReadiness.output(json(response).getBytes(UTF_8),128,39))
                .isInstanceOf(ResponseStatusException.class);
        for (var items : List.of(List.of(metadata),List.of(answer,answer),
                List.of(Map.of("type","reasoning","status","incomplete"),answer),
                List.of(Map.of("type","function_call"),answer),
                List.of(Map.of("type","message","role","assistant","status","completed",
                        "content",List.of(Map.of("type","refusal")))))) {
            response.put("output",items);
            assertThatThrownBy(() -> CodexReadiness.output(json(response).getBytes(UTF_8),128,40))
                    .isInstanceOf(ResponseStatusException.class);
        }
    }

    @Test
    void onlyExplicitFinalAnswerAfterCommentaryCanSelectRepositoryReads() {
        var progress = Map.of("type","message", "role","assistant", "status","completed", "phase","commentary",
                "content",List.of(Map.of("type","output_text","text","not answer data")));
        var answer = new HashMap<String,Object>(progress);
        answer.put("phase","final_answer");
        answer.put("content",List.of(Map.of("type","output_text","text","{\"page\":"),
                Map.of("type","output_text","text","3}")));
        assertThat(OpenAiEvidenceClient.completedText(List.of(progress,answer))).isEqualTo("{\"page\":3}");
        assertRejected(List.of(progress), "no-final");
        assertRejected(List.of(answer,progress), "extra-message");
        assertRejected(List.of(progress,answer,answer), "extra-message");
        answer.remove("phase");
        assertRejected(List.of(progress,answer), "ambiguous-phase");
        answer.put("phase","untrusted");
        assertRejected(List.of(answer), "ambiguous-phase");
        answer.put("phase","final_answer");
        answer.put("content",List.of(Map.of("type","refusal","refusal","not answer data")));
        assertRejected(List.of(progress,answer), "refusal");
        assertRejected(List.of(Map.of("type","function_call"),answer), "unexpected-item");
        answer.put("status","incomplete");
        assertRejected(List.of(answer), "message-status");
    }

    @Test
    void splitContentCannotSmuggleTwoReadDecisionsThroughTheJsonParser() {
        var part = Map.of("type","output_text","text","{\"page\":2}");
        var answer = Map.of("type","message","role","assistant","status","completed","content",List.of(part,part));
        String text = OpenAiEvidenceClient.completedText(List.of(answer));
        assertThatThrownBy(() -> object(text)).isInstanceOf(ResponseStatusException.class);
    }

    private static void assertRejected(List<?> items, String category) {
        assertThatThrownBy(() -> OpenAiEvidenceClient.completedText(items))
                .isInstanceOfSatisfying(OpenAiEvidenceClient.InvalidOutput.class, ex -> {
                    assertThat(ex.category).isEqualTo(category);
                    assertThat(ex.getReason()).isEqualTo("Invalid review contract");
                });
    }

    @Test
    void phaseIsAnAllowlistedChoiceNotAnExecutableInstruction() {
        assertThat(CodexReadiness.phase(" rollback ")).isEqualTo("ROLLBACK");
        for (String bad : List.of("README","release then testing","read another file","../secret"))
            assertThatThrownBy(() -> CodexReadiness.phase(bad)).isInstanceOf(ResponseStatusException.class);
    }

    @Test
    void rejectsUnapprovedOrChangedDocumentsBeforeAnyProviderCall(@TempDir Path dir) throws Exception {
        var path = Files.writeString(dir.resolve("README.md"), "A test fixture");
        Files.writeString(dir.resolve("notes.txt"), "not shared");
        var docs = CodexReadiness.documents(dir);
        assertThat(docs).containsOnlyKeys("README");
        var provider = mock(OpenAiEvidenceClient.class);
        var session = mock(CodexSession.class);
        var worker = new CodexReadiness(hash(json(docs)), dir, session, provider);
        Files.writeString(path, "different");
        var job = new CodexReadiness.Task(UUID.randomUUID(), null, "README", List.of());
        assertThat(worker.review(job, () -> true)).isEmpty();
        verifyNoInteractions(session, provider);
        Files.createSymbolicLink(dir.resolve("TESTING.md"),path);
        assertThatThrownBy(() -> CodexReadiness.documents(dir)).isInstanceOf(ResponseStatusException.class);
    }

    @Test
    void onlyConfirmedCliAnswerFromExpectedThreadCanBePublished() {
        UUID id = UUID.randomUUID();
        String log = """
                {"type":"thread.started","thread_id":"%s"}
                {"type":"turn.started"}
                {"type":"item.completed","item":{"type":"agent_message","text":"result"}}
                {"type":"turn.completed"}
                """.formatted(id);
        assertThat(CodexSession.result(log,id,"result")).isEqualTo(id);
        assertThatThrownBy(() -> CodexSession.result(log,UUID.randomUUID(),"result"))
                .isInstanceOf(ResponseStatusException.class);
        for (var tampered : List.of(log.replace("turn.completed","turn.failed"),
                log.replace("agent_message","command_execution"),log.replace("result","other"),log + log))
            assertThatThrownBy(() -> CodexSession.result(tampered,id,"result")).isInstanceOf(ResponseStatusException.class);
    }

    @Test
    void refusesToolItemsAndKeepsHostContextOutOfProviderPayload() {
        var request = new HashMap<String,Object>();
        request.put("model",CodexReadiness.MODEL);
        request.put("tools",List.of("shell"));
        request.put("input",List.of(Map.of("type","message","role","developer","content","private"),
                Map.of("type","message","role","user","content",List.of(Map.of("text","release")))));
        var payload = object(CodexReadiness.payload(CodexSession.transcript(request)));
        assertThat(payload).containsEntry("input",List.of(Map.of("role","user","content","release")))
                .containsEntry("store", false).containsEntry("max_output_tokens",256)
                .doesNotContainKeys("tools","metadata","previous_response_id");
        request.put("input",List.of(Map.of("type","function_call")));
        assertThatThrownBy(() -> CodexSession.transcript(request)).isInstanceOf(ResponseStatusException.class);
    }

    @Test
    void rejectsInconsistentMissingEvidenceAndOutOfRangeCitations() {
        var message = Map.of("type","message","role","assistant","status","completed","content",
                List.of(Map.of("type","output_text","text",json(Map.of("finding","COVERED","line",2)))));
        byte[] response = json(Map.of("model",CodexReadiness.MODEL,"status","completed","output",List.of(message),
                "usage",Map.of("input_tokens",200,"output_tokens",16))).getBytes(UTF_8);
        assertThat(CodexReadiness.parse(response,"TESTING","one\ntwo").finding()).startsWith("TESTING.md:2");
        assertThatThrownBy(() -> CodexReadiness.parse(response,"TESTING","one")).isInstanceOf(ResponseStatusException.class);
        assertThatThrownBy(() -> CodexReadiness.parse(response,"TESTING",null)).isInstanceOf(ResponseStatusException.class);
    }
}
