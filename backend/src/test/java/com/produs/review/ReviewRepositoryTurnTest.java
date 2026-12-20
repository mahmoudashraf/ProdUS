package com.produs.review;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.sun.net.httpserver.Headers;
import com.sun.net.httpserver.HttpExchange;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.web.server.ResponseStatusException;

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
    private boolean authorized = true;
    private final BooleanSupplier active = () -> authorized;
    private final RepositoryCheckout checkout = mock(RepositoryCheckout.class);
    private final RepositoryCheckout.Blob blob = new RepositoryCheckout.Blob("unit.ts","blob",16);
    private final OpenAiEvidenceClient provider = mock(OpenAiEvidenceClient.class);
    private final Map<String,Object> args = Map.of("path","unit.ts","startLine",1);

    private RepositoryTurn turn() {
        var task = new CodexReadiness.Task(job,null,"OVERVIEW",List.of(),List.of(),List.of(),"Private brief");
        return turn(task,List.of(blob));
    }

    private RepositoryTurn turn(CodexReadiness.Task task, List<RepositoryCheckout.Blob> tree) {
        var target = new ReviewRepository(UUID.randomUUID(),"GITHUB","test/unit","main","b".repeat(40));
        var explorer = new RepositoryExplorer(checkout,job,active,tree);
        return new RepositoryTurn(provider,task,target,explorer,tree.size(),active,System.nanoTime()+TimeUnit.SECONDS.toNanos(60));
    }

    private Map<String,Object> read(String id) {
        return new HashMap<>(Map.of("type","function_call","call_id",id,"name","repo_read","arguments",json(args)));
    }

    private Map<String,Object> reply(Object... items) {
        return new HashMap<>(Map.of("model",CodexReadiness.MODEL,"status","completed","output",List.of(items),
                "usage",Map.of("input_tokens",1683,"output_tokens",52)));
    }

    private void dispatch(RepositoryTurn turn, String name, String id, Map<String,Object> arguments) throws IOException {
        send(turn,reply(Map.of("type","function_call","name",name,"call_id",id,"arguments",json(arguments))),200);
        turn.tool(Map.of("tool",name,"callId",id,"arguments",arguments));
    }

    private Map<String,Object> message(String answer) {
        return reply(Map.of("type","message","role","assistant","status","completed",
                "content",List.of(Map.of("type","output_text","text",answer))));
    }

    private void complete(RepositoryTurn turn, String answer) throws IOException {
        send(turn,message(answer),200);
    }

    private Map<String,Object> issue(Object citation) {
        var row = ReviewSourceTest.issue();
        row.remove("file");
        row.remove("line");
        row.put("citation",citation);
        return row;
    }

    private String send(RepositoryTurn turn, Map<String,Object> reply, int status) throws IOException {
        var stream = new ByteArrayOutputStream();
        send(turn,reply,status,stream);
        return stream.toString(UTF_8);
    }

    private void send(RepositoryTurn turn, Map<String,Object> reply, int status, OutputStream stream) throws IOException {
        doReturn(Optional.of(json(reply).getBytes(UTF_8))).when(provider).requestOnce(any(),anyInt());
        exchange(turn,status,stream);
    }

    private void exchange(RepositoryTurn turn, int status, OutputStream stream) throws IOException {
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
        turn.handle(exchange);
        verify(exchange).sendResponseHeaders(eq(status),anyLong());
    }

    @Test
    void onlyReturnedPairsCanBeCitedAndTheObservationRetainsItsOriginalShape() throws Exception {
        var other = new RepositoryCheckout.Blob("another.ts","second",64);
        // Checkout represents redacted lines as empty strings, preserving line numbers.
        when(checkout.lines(job,blob,active)).thenReturn(List.of("", "one", "   "));
        when(checkout.lines(job,other,active)).thenReturn(List.of("two", ""));
        var task = new CodexReadiness.Task(job,null,"OVERVIEW",List.of(),List.of(),List.of(),"Private brief");
        var cases = Arrays.asList("1:2","2:1","1:1","2:2","1:3","2:3","3:1","1:02","",null,2);
        for (Object citation : cases) {
            var turn = turn(task,List.of(blob,other));
            dispatch(turn,"repo_read","call_a",args);
            dispatch(turn,"repo_read","call_b",Map.of("path",other.path(),"startLine",1));
            String answer = json(Map.of("findings",List.of(issue(citation))));
            if ("1:2".equals(citation) || "2:1".equals(citation)) {
                complete(turn,answer);
                var result = turn.finish(UUID.randomUUID(),answer);
                var observation = new ObjectMapper().readTree(result.finding());
                var row = observation.at("/findings/0");
                assertThat(row.has("citation")).isFalse();
                boolean first = "1:2".equals(citation);
                assertThat(row.path("file").asInt()).isEqualTo(first ? 1 : 2);
                assertThat(row.path("line").asInt()).isEqualTo(first ? 2 : 1);
                assertThat(row.path("path").asText()).isEqualTo(first ? blob.path() : other.path());
                assertThat(observation.path("reviewedLines").asInt()).isEqualTo(2);
            } else {
                assertThat(send(turn,message(answer),400)).isEmpty();
                assertThat(turn.diagnostics().stage()).isEqualTo("observation-citation");
            }
        }
        var requests = ArgumentCaptor.forClass(byte[].class);
        verify(provider,times(3*cases.size())).requestOnce(requests.capture(),anyInt());
        assertThat(new String(requests.getAllValues().get(1),UTF_8)).contains("\"enum\":[\"1:2\"]");
        assertThat(new String(requests.getValue(),UTF_8)).contains("\"enum\":[\"1:2\",\"2:1\"]");
    }

    @Test
    void emptyOrOversizedCitationListsAreNotOffered() {
        assertThatThrownBy(() -> SourceReadiness.repositoryFormat(null)).isInstanceOf(ResponseStatusException.class);
        assertThatThrownBy(() -> SourceReadiness.repositoryFormat(Set.of())).isInstanceOf(ResponseStatusException.class);
        assertThatThrownBy(() -> SourceReadiness.repositoryFormat(Set.of(""))).isInstanceOf(ResponseStatusException.class);
        var excessive = new HashSet<String>();
        for (int i=1; i<=241; i++) excessive.add("1:"+i);
        assertThatThrownBy(() -> SourceReadiness.repositoryFormat(excessive)).isInstanceOf(ResponseStatusException.class);
    }

    @Test
    void untrustedRepliesStillFailClosedWithContentFreeDiagnostics() throws Exception {
        String source = "return privateFixtureData;";
        when(checkout.lines(job,blob,active)).thenReturn(List.of(source));
        var row = issue("1:1");
        var invalid = new LinkedHashMap<String,String>();
        invalid.put("null","observation-json");
        invalid.put("{\"findings\":null}","observation-shape");
        invalid.put("{\"findings\":[null]}","observation-row");
        invalid.put(json(Map.of("findings",List.of(ReviewSourceTest.issue()))),"observation-citation");
        invalid.put(json(Map.of("findings",List.of(row,row))),"observation-duplicate");
        for (var key : List.of("file","line")) {
            var both = issue("1:1");
            both.put(key,1);
            invalid.put(json(Map.of("findings",List.of(both))),"observation-citation");
        }
        for (String title : List.of(source+" "+"x".repeat(48),"x".repeat(48),"ab ".repeat(34)," ","invalid\nrow")) {
            var modified = issue("1:1");
            modified.put("title",title);
            invalid.put(json(Map.of("findings",List.of(modified))),title.contains("x".repeat(48))
                    ? "observation-sensitive" : title.contains("\n") ? "observation-text-policy" : "observation-text-limit");
        }
        var badCitation = issue("1:9");
        badCitation.put("reason",source);
        invalid.put(json(Map.of("findings",List.of(badCitation))),"observation-citation");
        for (var entry : invalid.entrySet()) {
            var turn = turn();
            dispatch(turn,"repo_read","call_a",args);
            assertThat(send(turn,message(entry.getKey()),400)).isEmpty();
            assertThat(send(turn,message(entry.getKey()),400)).isEmpty();
            assertThat(turn.diagnostics().stage()).isEqualTo(entry.getValue());
            assertThat(turn.diagnostics().toString()).doesNotContain(source,blob.path(),"Private brief",turn.token);
        }
        verify(provider,times(2*invalid.size())).requestOnce(any(),anyInt());
    }

    @Test
    void rejectsUnfinishedProseBeforeStreamingWithNoRepairOrFakeEnding() throws Exception {
        when(checkout.lines(job,blob,active)).thenReturn(List.of("fixture"));
        for (String key : List.of("impact","reason","recommendation","verify")) {
            for (String value : List.of("A ".repeat(98)+"ver","Check the output...","Check the output\u2026",
                    "A ".repeat(110)+"z.", "   .")) {
                var turn = turn();
                dispatch(turn,"repo_read","call_a",args);
                var row = issue("1:1");
                row.put(key,value);
                assertThat(send(turn,message(json(Map.of("findings",List.of(row)))),400)).isEmpty();
                assertThat(turn.diagnostics().stage()).isEqualTo(value.length()>220
                        ? "observation-text-limit" : "observation-incomplete-prose");
                assertThat(turn.diagnostics().replies()).isEqualTo(2);
            }
        }
    }

    @Test
    void bothFullLengthFindingsFitWithFourLongPathsAndReceipt() throws Exception {
        var tree = new ArrayList<RepositoryCheckout.Blob>();
        for (int i=0; i<4; i++) {
            var file = new RepositoryCheckout.Blob("p".repeat(196)+i+".ts","blob"+i,16);
            tree.add(file);
            when(checkout.lines(job,file,active)).thenReturn(List.of("fixture"));
        }
        var task = new CodexReadiness.Task(job,null,"OVERVIEW",List.of(),List.of(),List.of(),"Private brief");
        var turn = turn(task,tree);
        for (int i=0; i<4; i++) {
            dispatch(turn,"repo_read","read_"+i,Map.of("path",tree.get(i).path(),"startLine",1));
        }
        var first = issue("1:1");
        var second = issue("4:1");
        String full = "Sample ".repeat(30)+"\"result\"s.";
        assertThat(full).hasSize(220);
        for (var row : List.of(first,second)) {
            row.put("title","Title ".repeat(16)+"more");
            row.put("service","Service ".repeat(9)+"planning");
            for (String field : List.of("impact","reason","recommendation","verify")) row.put(field,full);
        }
        String answer = json(Map.of("findings",List.of(first,second)));
        complete(turn,answer);
        var result = turn.finish(UUID.randomUUID(),answer);
        assertThat(result.finding().length()).isLessThanOrEqualTo(3936);
        var observation = ReviewJson.object(result.finding());
        observation.put("remainingTopics",List.of("PERFORMANCE","RELIABILITY"));
        observation.put("lastReceipt",Map.of("jobRevision",1,"status","accepted"));
        assertThat(json(observation).length()).isLessThanOrEqualTo(4096);
        var rows = new ObjectMapper().readTree(result.finding()).path("findings");
        assertThat(rows.size()).isEqualTo(2);
        for (var row : rows) {
            for (String field : List.of("impact","reason","recommendation","verify")) {
                assertThat(row.path(field).asText()).isEqualTo(full);
            }
        }
    }

    @Test
    void onlyTheCleanParaphraseReachesTheCliAndAllUsageCounts() throws Exception {
        String line = "return records.get(\"latest\");";
        when(checkout.lines(job,blob,active)).thenReturn(List.of(line,"other"));
        var turn = turn();
        dispatch(turn,"repo_read","call_a",args);
        var draft = issue("1:1");
        draft.put("title","Discard this draft");
        draft.put("reason",line+" is the expression.");
        String clean = json(Map.of("findings",List.of(issue("1:1"))));
        var first = message(json(Map.of("findings",List.of(draft))));
        first.put("usage",Map.of("input_tokens",321,"output_tokens",1100));
        doReturn(Optional.of(json(first).getBytes(UTF_8)),Optional.of(json(message(clean)).getBytes(UTF_8)))
                .when(provider).requestOnce(any(),anyInt());
        var stream = new ByteArrayOutputStream();
        exchange(turn,200,stream);
        assertThat(stream.toString(UTF_8)).contains("Late limit","\"input_tokens\":2004","\"output_tokens\":1152")
                .doesNotContain("Discard this draft","records.get");
        var result = turn.finish(UUID.randomUUID(),clean);
        assertThat(result.finding()).contains("Late limit").doesNotContain("Discard this draft","records.get");
        assertThat(result.inputTokens()).isEqualTo(3687);
        assertThat(result.outputTokens()).isEqualTo(1204);
        var requests = ArgumentCaptor.forClass(byte[].class);
        verify(provider,times(3)).requestOnce(requests.capture(),anyInt());
        var mapper = new ObjectMapper();
        var original = mapper.readTree(requests.getAllValues().get(1));
        var reword = mapper.readTree(requests.getValue());
        assertThat(original.path("instructions").asText()).contains("Never quote","long identifier");
        assertThat(reword.path("instructions").asText()).contains("paraphrase","1:1");
        assertThat(reword.has("tools") || reword.has("tool_choice")).isFalse();
        assertThat(reword.path("max_output_tokens").asInt()).isEqualTo(1148);
        assertThat(reword.path("input")).isEqualTo(original.path("input"));
        assertThat(reword.path("text")).isEqualTo(original.path("text"));
        assertThat(reword.toString()).doesNotContain("Discard this draft");
        verify(checkout,times(1)).lines(job,blob,active);
    }

    @Test
    void secondRejectionToolRequestOrChangedEvidenceNeverGetsAnotherAttempt() throws Exception {
        String line = "return privateFixtureData;";
        when(checkout.lines(job,blob,active)).thenReturn(List.of(line,"other"));
        var draft = issue("1:1");
        draft.put("reason",line+" is the expression.");
        var quoted = message(json(Map.of("findings",List.of(draft))));
        var secret = issue("1:1");
        secret.put("reason","x".repeat(48));
        var cases = new LinkedHashMap<Map<String,Object>,String>();
        cases.put(quoted,"observation-quote");
        cases.put(message(json(Map.of("findings",List.of(secret)))),"observation-sensitive");
        cases.put(message(json(Map.of("findings",List.of(issue("1:2"))))),"observation-reword-evidence");
        cases.put(message(json(Map.of("findings",List.of()))),"observation-reword-evidence");
        cases.put(reply(read("call_b")),"unexpected-item");
        cases.put(message("{}"),"observation-shape");
        for (var entry : cases.entrySet()) {
            var turn = turn();
            dispatch(turn,"repo_read","call_a",args);
            doReturn(Optional.of(json(quoted).getBytes(UTF_8)),Optional.of(json(entry.getKey()).getBytes(UTF_8)))
                    .when(provider).requestOnce(any(),anyInt());
            var stream = new ByteArrayOutputStream();
            exchange(turn,400,stream);
            exchange(turn,400,stream);
            assertThat(stream.size()).isZero();
            assertThat(turn.diagnostics().stage()).isEqualTo(entry.getValue());
            assertThat(turn.diagnostics().toString()).doesNotContain(line,"x".repeat(48),"unit.ts");
            assertThat(turn.diagnostics().accepted()).isOne();
        }
        verify(provider,times(3*cases.size())).requestOnce(any(),anyInt());
        verify(checkout,times(cases.size())).lines(job,blob,active);
    }

    @Test
    void noEighthRequestOrParaphraseWithoutInputOrOutputHeadroom() throws Exception {
        String line = "return privateFixtureData;";
        when(checkout.lines(job,blob,active)).thenReturn(List.of(line));
        var draft = issue("1:1");
        draft.put("reason",line+" is the expression.");
        var quoted = message(json(Map.of("findings",List.of(draft))));
        var full = turn();
        for (int i=0; i<5; i++) dispatch(full,"repo_find","find_"+i,Map.of("query","unit","content",false));
        dispatch(full,"repo_read","call_a",args);
        assertThat(send(full,quoted,400)).isEmpty();
        assertThat(full.diagnostics().stage()).isEqualTo("observation-quote-limits");
        verify(provider,times(7)).requestOnce(any(),anyInt());
        for (boolean input : List.of(false,true)) {
            var turn = turn();
            var read = reply(read("call_a"));
            read.put("usage",Map.of("input_tokens",1000,"output_tokens",1100));
            send(turn,read,200);
            turn.tool(Map.of("tool","repo_read","callId","call_a","arguments",args));
            quoted.put("usage",Map.of("input_tokens",input ? 109000 : 1000,"output_tokens",input ? 50 : 1100));
            assertThat(send(turn,quoted,400)).isEmpty();
            assertThat(turn.diagnostics().stage()).isEqualTo("observation-quote-limits");
        }
        verify(provider,times(11)).requestOnce(any(),anyInt());
    }

    @Test
    void rewordMustFitRemainingCumulativeBytesEvenWhenTheDraftFits() throws Exception {
        String line = "return privateFixtureData;";
        when(checkout.lines(job,blob,active)).thenReturn(List.of(line));
        var turn = turn();
        dispatch(turn,"repo_read","call_a",args);
        // Simulate an earlier long transcript leaving room for only one tool-free request.
        org.springframework.test.util.ReflectionTestUtils.setField(turn,"requestBytes",96_000);
        var row = issue("1:1");
        row.put("reason",line+" is the expression.");
        assertThat(send(turn,message(json(Map.of("findings",List.of(row)))),400)).isEmpty();
        assertThat(turn.diagnostics().stage()).isEqualTo("observation-quote-limits");
        assertThat(turn.diagnostics().replies()).isEqualTo(2);
        verify(provider,times(2)).requestOnce(any(),anyInt());
    }

    @Test
    void ambiguousCallAndRevokedGrantNeverRetryOrStream() throws Exception {
        String line = "return privateFixtureData;";
        when(checkout.lines(job,blob,active)).thenReturn(List.of(line));
        var draft = issue("1:1");
        draft.put("reason",line+" is the expression.");
        var quoted = message(json(Map.of("findings",List.of(draft))));
        for (boolean revoke : List.of(false,true)) {
            var turn = turn();
            dispatch(turn,"repo_read","call_a",args);
            doAnswer(call -> {
                authorized = !revoke;
                return revoke ? Optional.of(json(quoted).getBytes(UTF_8)) : Optional.empty();
            }).when(provider).requestOnce(any(),anyInt());
            var stream = new ByteArrayOutputStream();
            exchange(turn,400,stream);
            authorized = true;
            exchange(turn,400,stream);
            assertThat(stream.size()).isZero();
            assertThat(turn.diagnostics().stage()).isEqualTo(revoke ? "response" : "provider");
        }
        verify(provider,times(4)).requestOnce(any(),anyInt());
    }

    @Test
    void unchangedCliTextAndActiveGrantAreRequiredEvenWithoutFindings() throws Exception {
        when(checkout.lines(job,blob,active)).thenReturn(List.of("fixture"));
        String answer = json(Map.of("findings",List.of()));
        for (String reason : List.of("cli-text","inactive")) {
            var turn = turn();
            dispatch(turn,"repo_read","call_a",args);
            complete(turn,answer);
            authorized = !reason.equals("inactive");
            assertThatThrownBy(() -> turn.finish(UUID.randomUUID(),authorized ? answer+" " : answer))
                    .isInstanceOf(ResponseStatusException.class);
            assertThat(turn.diagnostics().stage()).isEqualTo("observation-"+reason);
        }
    }

    @Test
    void resumedPhaseCanFollowACallerToItsImplementationBeforeFinishing() throws Exception {
        var earlier = new CodexReadiness.Turn("OVERVIEW","Earlier observation","Earlier brief");
        var task = new CodexReadiness.Task(job,UUID.randomUUID(),"RELIABILITY",List.of(earlier),List.of(),List.of(),"Private brief");
        var impl = new RepositoryCheckout.Blob("other.ts","implementation",62);
        var turn = turn(task,List.of(blob,impl));
        when(checkout.lines(job,blob,active)).thenReturn(List.of("export { run } from './other';"));
        when(checkout.lines(job,impl,active)).thenReturn(List.of("function run() { return work(); }"));
        dispatch(turn,"repo_find","locate",Map.of("query","unit","content",false));
        dispatch(turn,"repo_read","caller",args);
        dispatch(turn,"repo_read","target",Map.of("path",impl.path(),"startLine",1));
        var answer = json(Map.of("findings",List.of(issue("2:1"))));
        complete(turn,answer);
        assertThat(turn.finish(task.thread(),answer).finding()).contains("other.ts");
        var requests = ArgumentCaptor.forClass(byte[].class);
        verify(provider,times(4)).requestOnce(requests.capture(),anyInt());
        var mapper = new ObjectMapper();
        for(int i=0;i<4;i++){
            var request=mapper.readTree(requests.getAllValues().get(i));
            var history=request.path("input");
            assertThat(history.get(0).path("content").asText()).isEqualTo(json(Map.of("completedPhase","OVERVIEW")));
            assertThat(history.get(1).path("content").asText()).isEqualTo("Earlier observation");
            assertThat(history.get(2).path("content").asText()).isEqualTo(turn.input()).contains("RELIABILITY","Private brief");
            assertThat(history.toString()).doesNotContain("Earlier brief");
            assertThat(request.path("instructions").asText()).contains("Current phase: RELIABILITY",
                    "Tool calls left: "+(6-i), "Reads left: "+Math.min(4,5-i));
            assertThat(request.path("tool_choice").asText()).isEqualTo(i<2?"required":"auto");
            assertThat(request.path("tools").size()).isEqualTo(2);
            if(i==2)assertThat(request.path("instructions").asText()).contains("implementation with repo_read in this same phase");
        }
    }

    @Test
    void searchConsumesContinuationSlotsAndExhaustionNeverAdvertisesMoreTools() throws Exception {
        var turn=turn();
        when(checkout.lines(job,blob,active)).thenReturn(List.of("export const count = 1;"));
        for(int i=0;i<5;i++)dispatch(turn,"repo_find","find_"+i,Map.of("query","count","content",false));
        dispatch(turn,"repo_read","last",args);
        complete(turn,json(Map.of("findings",List.of())));
        var requests = ArgumentCaptor.forClass(byte[].class);
        verify(provider,times(7)).requestOnce(requests.capture(),anyInt());
        var mapper=new ObjectMapper();
        var lastRead=mapper.readTree(requests.getAllValues().get(5));
        assertThat(lastRead.path("instructions").asText()).contains("Tool calls left: 1","Reads left: 1");
        var end=mapper.readTree(requests.getValue());
        assertThat(end.has("tools")).isFalse();
        assertThat(end.path("instructions").asText()).contains("No more tools this phase").doesNotContain("Tools now:");
    }

    @Test
    void fullSparseWindowsFitTheSevenRequestBudgetWithProviderFieldLimits() throws Exception {
        var earlier = new CodexReadiness.Turn("OVERVIEW","Earlier observation","Earlier brief");
        var task = new CodexReadiness.Task(job,UUID.randomUUID(),"PERFORMANCE",List.of(earlier),List.of(),List.of(),"Private brief");
        var file = new RepositoryCheckout.Blob("large.ts","blob",524288);
        var turn = turn(task,List.of(file));
        var lines = new ArrayList<>(Collections.nCopies(500000,""));
        // Six digits, separator, 40 source bytes and escaped newline: exactly 3,000 bytes per read.
        lines.addAll(Collections.nCopies(240,"0123456789".repeat(4)));
        when(checkout.lines(job,file,active)).thenReturn(lines);
        for (String query : List.of("","large")) {
            dispatch(turn,"repo_find","find_"+query,Map.of("query",query,"content",false));
        }
        for (int i=0; i<4; i++) {
            dispatch(turn,"repo_read","read_"+i,Map.of("path",file.path(),"startLine",500001+i*60));
        }
        String answer = json(Map.of("findings",List.of()));
        complete(turn,answer);
        var result = turn.finish(task.thread(),answer);
        assertThat(result.finding()).contains("\"findings\":[]","\"reviewedLines\":240");
        assertThat(turn.diagnostics().readWindows()).isEqualTo(4);
        var requests = ArgumentCaptor.forClass(byte[].class);
        verify(provider,times(7)).requestOnce(requests.capture(),anyInt());
        int total = requests.getAllValues().stream().mapToInt(b -> b.length).sum();
        var mapper = new ObjectMapper();
        var last = mapper.readTree(requests.getValue());
        assertThat(last.has("tools")).isFalse();
        assertThat(last.path("instructions").asText()).contains("Current phase: PERFORMANCE","No more tools this phase");
        var format = last.at("/text/format");
        var fields = format.at("/schema/properties/findings/items/properties");
        assertThat(fields.has("file") || fields.has("line")).isFalse();
        var options = fields.at("/citation/enum");
        assertThat(options.size()).isEqualTo(240);
        for (int i=0; i<240; i++) assertThat(options.get(i).asText()).isEqualTo("1:"+(500001+i));
        Map.of("title",100,"impact",220,"reason",220,"recommendation",220,"verify",220,"service",80)
                .forEach((key,limit) -> {
                    assertThat(fields.path(key).path("minLength").asInt()).isOne();
                    assertThat(fields.path(key).path("maxLength").asInt()).isEqualTo(limit);
                    if (limit == 220) {
                        assertThat(fields.path(key).path("description").asText()).contains("Aim for");
                        assertThat(fields.path(key).path("pattern").asText()).endsWith("$");
                    }
                });
        int size = mapper.writeValueAsBytes(format).length;
        assertThat(size).isLessThan(4096);
        assertThat(total).isLessThan(100_000);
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
