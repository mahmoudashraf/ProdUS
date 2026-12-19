package com.produs.review;

import com.sun.net.httpserver.Headers;
import com.sun.net.httpserver.HttpExchange;
import org.junit.jupiter.api.Test;

import java.io.*;
import java.net.URI;
import java.util.*;
import java.util.concurrent.TimeUnit;
import java.util.function.BooleanSupplier;

import static com.produs.review.ReviewJson.json;
import static java.nio.charset.StandardCharsets.UTF_8;
import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.*;

class ReviewRepositoryTurnTest {
    private final UUID job = UUID.randomUUID();
    private final BooleanSupplier active = () -> true;
    private final RepositoryCheckout checkout = mock(RepositoryCheckout.class);
    private final RepositoryCheckout.Blob blob = new RepositoryCheckout.Blob("unit.ts","blob",16);
    private final OpenAiEvidenceClient provider = mock(OpenAiEvidenceClient.class);
    private final Map<String,Object> args = Map.of("path","unit.ts","startLine",1);

    private RepositoryTurn turn() {
        var task = new CodexReadiness.Task(job,null,"OVERVIEW",List.of(),List.of(),List.of(),"Private brief");
        var target = new ReviewRepository(UUID.randomUUID(),"GITHUB","test/unit","main","b".repeat(40));
        var explorer = new RepositoryExplorer(checkout,job,active,List.of(blob));
        return new RepositoryTurn(provider,task,target,explorer,1,active,System.nanoTime()+TimeUnit.SECONDS.toNanos(60));
    }

    private Map<String,Object> read(String id) {
        return new HashMap<>(Map.of("type","function_call","call_id",id,"name","repo_read","arguments",json(args)));
    }

    private Map<String,Object> reply(Object... items) {
        return new HashMap<>(Map.of("model",CodexReadiness.MODEL,"status","completed","output",List.of(items),
                "usage",Map.of("input_tokens",1683,"output_tokens",52)));
    }

    private String send(RepositoryTurn turn, Map<String,Object> reply, int status) throws IOException {
        var stream = new ByteArrayOutputStream();
        send(turn,reply,status,stream);
        return stream.toString(UTF_8);
    }

    private void send(RepositoryTurn turn, Map<String,Object> reply, int status, OutputStream stream) throws IOException {
        var exchange = mock(HttpExchange.class);
        var headers = new Headers();
        headers.set("Authorization","Bearer " + turn.token);
        when(exchange.getRequestMethod()).thenReturn("POST");
        when(exchange.getRequestURI()).thenReturn(URI.create("/v1/responses"));
        when(exchange.getRequestHeaders()).thenReturn(headers);
        when(exchange.getResponseHeaders()).thenReturn(new Headers());
        when(exchange.getResponseBody()).thenReturn(stream);
        when(exchange.getResponseCode()).thenReturn(status == 200 ? 200 : -1);
        var brief = Map.of("role","user","content",List.of(Map.of("text",turn.input())));
        when(exchange.getRequestBody()).thenReturn(new ByteArrayInputStream(json(Map.of(
                "model",CodexReadiness.MODEL,"input",List.of(brief))).getBytes(UTF_8)));
        when(provider.requestOnce(any(),anyInt())).thenReturn(Optional.of(json(reply).getBytes(UTF_8)));
        turn.handle(exchange);
        verify(exchange).sendResponseHeaders(eq(status),anyLong());
    }

    @Test
    void brokenStreamIsNotACompletedWriteOrDispatch() throws Exception {
        var turn = turn();
        var broken = new ByteArrayOutputStream() {
            @Override public void close() throws IOException { throw new IOException("private cause"); }
        };
        send(turn,reply(read("call_a")),200,broken);
        assertThat(turn.diagnostics()).isEqualTo(new RepositoryTurn.Diagnostics("stream-write",1,1,0,0,0,0,1683,52));
        assertThatThrownBy(() -> turn.tool(Map.of("tool","repo_read","callId","call_a","arguments",args)))
                .isInstanceOf(RuntimeException.class);
        verifyNoInteractions(checkout);
    }

    @Test
    void acceptsOptionalStatusOnlyOnCompletedDirectCallsAndCountsReturnedWindows() throws Exception {
        var turn = turn();
        when(checkout.lines(job,blob,active)).thenReturn(List.of("fixture"));
        var call = read("call_a");
        assertThat(send(turn,reply(call),200)).contains("response.completed","call_a");
        assertThat(turn.diagnostics()).isEqualTo(new RepositoryTurn.Diagnostics("await-cli-tool",1,1,1,0,0,0,1683,52));
        verifyNoInteractions(checkout);
        var request = Map.of("tool","repo_read","callId","call_a","arguments",args);
        assertThat(turn.tool(request)).contains("fixture");
        assertThat(turn.diagnostics()).isEqualTo(new RepositoryTurn.Diagnostics("tool-result",1,1,1,1,1,1,1683,52));

        var second = read("call_b");
        second.put("status",null);
        second.put("namespace",null);
        second.put("async",false);
        second.put("caller",Map.of("type","direct"));
        send(turn,reply(Map.of("type","reasoning","status","completed"),second),200);
        assertThat(turn.tool(Map.of("tool","repo_read","callId","call_b","arguments",args))).contains("error");
        assertThat(turn.diagnostics()).isEqualTo(new RepositoryTurn.Diagnostics("tool-result",2,2,2,2,2,1,3366,104));
        send(turn,reply(call),400);
        assertThat(turn.diagnostics()).isEqualTo(new RepositoryTurn.Diagnostics("tool-duplicate",3,2,2,2,2,1,5049,156));
        verify(provider,times(3)).requestOnce(any(),anyInt());
    }

    @Test
    void rejectedItemsNeverReachTheCliOrCountAsAccepted() throws Exception {
        for (var field : List.of("status","async","namespace","caller","name","call_id","arguments")) {
            List<?> bad = switch (field) {
                case "status" -> List.of("incomplete","in_progress","",false);
                case "async" -> List.of(true,"false");
                case "namespace" -> List.of("other","");
                case "caller" -> List.of(Map.of("type","program"),Map.of("type","direct","extra",true));
                case "name" -> List.of("unknown");
                case "call_id" -> List.of("bad id","");
                default -> List.of("invalid","[]","{}","{\"path\":\"unit.ts\",\"startLine\":1,\"startLine\":2}",
                        json(Map.of("path","unit.ts","startLine",0)),json(Map.of("path","unit.ts","startLine","1")),
                        json(Map.of("path","unit.ts","startLine",1,"more",true)));
            };
            for (var value : bad) {
                var call = read("sensitive_id");
                call.put(field,value);
                var turn = turn();
                assertThat(send(turn,reply(call),400)).isEmpty();
                var d = turn.diagnostics();
                assertThat(d.accepted()).isZero();
                assertThat(d.written()).isZero();
                assertThat(d.inputTokens()).isEqualTo(1683);
                assertThat(d.stage()).startsWith("tool-");
                assertThat(d.toString()).doesNotContain("sensitive_id","unit.ts","Private brief",turn.token);
            }
        }
        verifyNoInteractions(checkout);
    }

    @Test
    void rejectsPartialResultsAndCompetingOutput() throws Exception {
        var call = read("call_a");
        call.put("status","completed");
        for (var field : List.of("status","error","incomplete_details")) {
            var response = reply(call);
            response.put(field,"incomplete");
            var turn = turn();
            send(turn,response,400);
            assertThat(turn.diagnostics().stage()).isEqualTo("response");
            assertThat(turn.diagnostics().replies()).isZero();
        }
        for (var other : List.of(read("call_b"),Map.of("type","message","phase","commentary"),
                Map.of("type","message","phase","final_answer"),Map.of("type","reasoning","status","incomplete"))) {
            var turn = turn();
            send(turn,reply(other,call),400);
            assertThat(turn.diagnostics().stage()).isIn("tool-count","tool-companion");
            assertThat(turn.diagnostics().accepted()).isZero();
        }
        verifyNoInteractions(checkout);
    }

    @Test
    void searchIsNotAReadAndMismatchedCliArgumentsNeverDispatch() throws Exception {
        var turn = turn();
        var search = Map.of("query","unit","content",false);
        var call = Map.of("type","function_call","status","completed","name","repo_find",
                "call_id","call_a","arguments",json(search));
        send(turn,reply(call),200);
        turn.tool(Map.of("tool","repo_find","callId","call_a","arguments",search));
        assertThat(turn.diagnostics().returned()).isOne();
        assertThat(turn.diagnostics().readWindows()).isZero();
        send(turn,reply(read("call_b")),200);
        assertThatThrownBy(() -> turn.tool(Map.of("tool","repo_read","callId","call_b","arguments",search)))
                .isInstanceOf(RuntimeException.class);
        assertThat(turn.diagnostics()).isEqualTo(new RepositoryTurn.Diagnostics("cli-tool-match",2,2,2,1,1,0,3366,104));
        verifyNoInteractions(checkout);
    }
}
