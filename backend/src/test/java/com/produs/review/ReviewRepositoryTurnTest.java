package com.produs.review;

import com.sun.net.httpserver.Headers;
import com.sun.net.httpserver.HttpExchange;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

import java.io.*;
import java.net.URI;
import java.util.*;
import java.util.concurrent.TimeUnit;

import static com.produs.review.ReviewJson.*;
import static java.nio.charset.StandardCharsets.UTF_8;
import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.*;

class ReviewRepositoryTurnTest {
    private boolean active = true;
    private final OpenAiEvidenceClient provider = mock(OpenAiEvidenceClient.class);
    private RepositoryTurn turn = new RepositoryTurn(provider,()->active,System.nanoTime()+TimeUnit.MINUTES.toNanos(1));

    @Test
    void extendedBudgetRequiresMatchingAdmissionAndReservesTimeForBothTopics() {
        var config = new ReviewProperties();
        ReviewSchema.specialist(config);
        config.setBindingId("test-review");
        config.setApplicationSubject("owner");
        config.setPilotId("review-test");
        config.setConnectedRepositories(true);
        config.setOwnerEvidenceEnabled(true);
        var source = ReviewProperties.Mode.SOURCE;
        var evidence = ReviewProperties.Mode.EVIDENCE;
        String normal = config.admissionScope(source);
        String saved = config.admissionScope(evidence);
        assertThat(config.admissionReservation(source)).isEqualTo(300_000);
        config.setExtendedRepositoryReview(true);
        assertThat(config.admissionScope(source)).isNotEqualTo(normal);
        assertThat(config.admissionReservation(source)).isEqualTo(900_000);
        assertThat(config.admissionScope(evidence)).isEqualTo(saved);
        assertThat(config.admissionReservation(evidence)).isEqualTo(50_000);
        assertThat(ReviewEvents.sourceDelay(ReviewPlan.LEGACY, 1, 326_000, config.repositoryBudget())).isZero();
        config.setConnectedRepositories(false);
        assertThat(config.reservation(source)).isEqualTo(100_000);
    }

    @Test
    void sevenTurnsFitWithinHostDeadlineWithoutExtendingThePerTurnReservation() {
        var plan = new ReviewPlan(ReviewPlan.ENGINEERING, true);
        var extended = ReviewProperties.RepositoryBudget.EXTENDED;
        long remaining = 900_000;
        for (int completed = 0; completed < plan.turns(); completed++) {
            var turn = ReviewEvents.turnBudget(plan, completed, remaining, extended);
            assertThat(turn.micros).isEqualTo(extended.micros);
            assertThat(turn.seconds).isBetween(60, extended.seconds);
            remaining -= turn.windowMillis();
            long delay = ReviewEvents.sourceDelay(plan, completed + 1, remaining, extended);
            if (completed < 6) assertThat(delay).isBetween(30_000L, 180_000L);
            else assertThat(delay).isZero();
            remaining -= delay;
        }
        assertThat(remaining).isGreaterThanOrEqualTo(30_000);
        assertThat(ReviewEvents.turnBudget(plan, 0, 120_000, extended)).isNull();
        assertThat(ReviewEvents.turnBudget(plan, 7, 900_000, extended)).isNull();
    }

    @Test
    void extendedTurnAccountsForNativeHistoryAcrossRequestsAndStopsAtItsReservation() throws Exception {
        turn = new RepositoryTurn(provider, ()->active, System.nanoTime() + TimeUnit.MINUTES.toNanos(2),
                ReviewProperties.RepositoryBudget.EXTENDED, false);
        var large = object(RepositoryFixture.response(RepositoryFixture.finalMessage(List.of())).orElseThrow());
        large.put("usage", Map.of("input_tokens", 121000, "output_tokens", 2000));
        when(provider.nativeResponse(any(), anyInt())).thenReturn(Optional.of(json(large).getBytes(UTF_8)));
        for (int i=0; i<3; i++) exchange(nativeRequest(), 200);
        exchange(nativeRequest(), 400);
        verify(provider, times(3)).nativeResponse(any(), anyInt());
    }

    @Test
    void growingNativeThreadLeavesRoomForTheResultAndACitationCorrection() throws Exception {
        turn = new RepositoryTurn(provider, () -> active, System.nanoTime()+TimeUnit.MINUTES.toNanos(2),
                ReviewProperties.RepositoryBudget.EXTENDED, false);
        var inspect = object(RepositoryFixture.response(RepositoryFixture.command("call_1","ls")).orElseThrow());
        var answer = object(RepositoryFixture.response(RepositoryFixture.finalMessage(List.of())).orElseThrow());
        inspect.put("usage", Map.of("input_tokens", 80000, "output_tokens", 1000));
        answer.put("usage", Map.of("input_tokens", 84000, "output_tokens", 1000));
        when(provider.nativeResponse(any(),anyInt())).thenReturn(Optional.of(json(inspect).getBytes(UTF_8)),
                Optional.of(json(inspect).getBytes(UTF_8)), Optional.of(json(answer).getBytes(UTF_8)));
        exchange(nativeRequest(),200);
        exchange(nativeRequest(),200);
        exchange(nativeRequest(),200);
        turn.verify("{\"findings\":[]}");
        exchange(nativeRequest(),200);
        turn.verify("{\"findings\":[]}");
        var sent = org.mockito.ArgumentCaptor.forClass(byte[].class);
        verify(provider,times(4)).nativeResponse(sent.capture(),anyInt());
        var calls = sent.getAllValues();
        assertThat(object(calls.get(1))).doesNotContainKey("tool_choice");
        assertThat(object(calls.get(2))).containsEntry("tool_choice", "none");
        assertThat(object(calls.get(3))).containsEntry("tool_choice", "none");
        assertThat(turn.inputTokens()).isEqualTo(328000);
        assertThat(turn.outputTokens()).isEqualTo(4000);
    }

    @ParameterizedTest
    @CsvSource({"false,false,true,4096", "true,true,true,4096", "true,false,false,4096", "true,false,true,8192"})
    void onlyFundedDiscoverySkillTurnsCanUseMoreOutput(boolean extended, boolean overview,
                                                       boolean discovery, int expected) throws Exception {
        var budget = extended ? ReviewProperties.RepositoryBudget.EXTENDED : ReviewProperties.RepositoryBudget.STANDARD;
        turn = new RepositoryTurn(provider, () -> active, System.nanoTime()+TimeUnit.MINUTES.toNanos(2),
                budget, overview, discovery);
        var answer = object(RepositoryFixture.response(RepositoryFixture.finalMessage(List.of())).orElseThrow());
        answer.put("usage", Map.of("input_tokens", 5000, "output_tokens", 5000));
        when(provider.nativeResponse(any(), anyInt())).thenReturn(Optional.of(json(answer).getBytes(UTF_8)));
        exchange(nativeRequest(), expected == 8192 ? 200 : 400);
        var sent = org.mockito.ArgumentCaptor.forClass(byte[].class);
        verify(provider).nativeResponse(sent.capture(),anyInt());
        assertThat(object(sent.getValue())).containsEntry("max_output_tokens", expected);
        if (expected == 8192) {
            turn.verify("{\"findings\":[]}");
            assertThat(turn.outputTokens()).isEqualTo(5000);
        } else assertThat(turn.rejection()).isEqualTo(RepositoryTurn.Rejection.EXCESS_OUTPUT);
    }

    private Map<String,Object> astraRequest() {
        var request = nativeRequest();
        request.put("model",RepositoryTurn.ASTRA);
        request.remove("tools");
        request.put("input",List.of(Map.of("role","developer","type","additional_tools","tools",List.of(
                Map.of("type","namespace","name","functions","tools",List.of(
                        Map.of("type","custom","name","exec"),Map.of("type","function","name","wait"),
                        Map.of("type","function","name","request_user_input_async"))),
                Map.of("type","namespace","name","collaboration","tools",List.of(
                        Map.of("type","function","name","spawn_agent"))))),Map.of("role","user","content","review")));
        return request;
    }

    @Test
    void inlineToolsRequireAstraDeveloperAndCannotDelegate() throws Exception {
        var budget = ReviewProperties.RepositoryBudget.EXTENDED.track(RepositoryTurn.ASTRA,u -> {});
        long until = System.nanoTime()+TimeUnit.MINUTES.toNanos(2);
        var mini = astraRequest();
        mini.put("model",CodexReadiness.MODEL);
        mini.put("tools",List.of());
        exchange(mini,400);
        for (var invalid : List.of(json(astraRequest()).replace("developer","user"),
                json(astraRequest()).replace("namespace","web_search"),json(astraRequest()).replace("exec","other"))) {
            turn = new RepositoryTurn(provider, () -> active, until, budget, false, true);
            exchange(object(invalid),400);
        }
        verifyNoInteractions(provider);
        var answer = object(RepositoryFixture.response(Map.of("type","function_call",
                "namespace","collaboration","name","spawn_agent")).orElseThrow());
        answer.put("model",RepositoryTurn.ASTRA);
        when(provider.nativeResponse(any(),anyInt())).thenReturn(Optional.of(json(answer).getBytes(UTF_8)));
        turn = new RepositoryTurn(provider, () -> active, until, budget, false, true);
        exchange(astraRequest(),400);
        verify(provider).nativeResponse(argThat(bytes -> {
            String input = json(object(bytes).get("input"));
            return input.contains("exec") && input.contains("wait") && !input.contains("collaboration")
                    && !input.contains("request_user_input");
        }),anyInt());
    }

    @Test
    void allowsOnlyKnownAstraToolCallsWithOptionalFunctionsNamespace() throws Exception {
        var budget = ReviewProperties.RepositoryBudget.EXTENDED.track(RepositoryTurn.ASTRA,u -> {});
        long until = System.nanoTime()+TimeUnit.MINUTES.toNanos(2);
        for (String namespace : List.of("functions","","other")) {
            for (String name : List.of("exec","wait","spawn_agent")) {
                var call = new HashMap<String,Object>();
                call.put("type",name.equals("exec") ? "custom_tool_call" : "function_call");
                call.put("name",name);
                if (!namespace.isEmpty()) call.put("namespace",namespace);
                var answer = object(RepositoryFixture.response(call).orElseThrow());
                answer.put("model",RepositoryTurn.ASTRA);
                when(provider.nativeResponse(any(),anyInt())).thenReturn(Optional.of(json(answer).getBytes(UTF_8)));
                turn = new RepositoryTurn(provider, () -> active, until, budget, false, true);
                exchange(astraRequest(),name.equals("spawn_agent") || namespace.equals("other") ? 400 : 200);
            }
        }
    }

    @Test
    void trackedAstraUsesOnlyItsOwnModelAndRates() throws Exception {
        var rows = new ArrayList<RepositoryTurn.Usage>();
        var budget = ReviewProperties.RepositoryBudget.EXTENDED.track(RepositoryTurn.ASTRA,rows::add).within(65_000);
        long until = System.nanoTime()+TimeUnit.MINUTES.toNanos(2);
        assertThat(budget.model).isEqualTo("gpt-6.3-astra");
        assertThatThrownBy(() -> budget.track("unapproved",rows::add)).isInstanceOf(RuntimeException.class);
        var request = astraRequest();
        exchange(request,400);
        turn = new RepositoryTurn(provider, () -> active, until, budget, true, true);
        exchange(nativeRequest(),400);
        verifyNoInteractions(provider);

        var answer = object(RepositoryFixture.response(RepositoryFixture.finalMessage(List.of())).orElseThrow());
        answer.put("model","gpt-6.3-astra");
        answer.put("usage",Map.of("input_tokens",272000,"output_tokens",10));
        when(provider.nativeResponse(any(),anyInt())).thenReturn(Optional.of(json(answer).getBytes(UTF_8)),
                RepositoryFixture.response(RepositoryFixture.finalMessage(List.of())));
        turn = new RepositoryTurn(provider, () -> active, until, budget, false, true);
        exchange(request,200);
        verify(provider).nativeResponse(argThat(bytes -> "gpt-6.3-astra".equals(object(bytes).get("model"))),anyInt());
        assertThat(rows.getFirst().uncachedQuarterMicros()).isEqualTo(32L*272000+160L*10);
        assertThat(new RepositoryTurn.Usage(1,"gpt-6.3-astra",272001,10,null,null,true).uncachedQuarterMicros())
                .isEqualTo(64L*272001+240L*10);
        exchange(request,400);
        assertThat(turn.rejection()).isEqualTo(RepositoryTurn.Rejection.MODEL);
        assertThat(rows).hasSize(1);
    }

    @Test
    void trackingDoesNotChargeOrCapEvenLongNativeResponses() throws Exception {
        var rows = new ArrayList<RepositoryTurn.Usage>();
        var budget = ReviewProperties.RepositoryBudget.EXTENDED.track(CodexReadiness.MODEL,rows::add);
        turn = new RepositoryTurn(provider, () -> active, System.nanoTime()+TimeUnit.MINUTES.toNanos(2),
                budget, false, true);
        var request = nativeRequest();
        request.put("input", List.of(Map.of("role","user","content","history ".repeat(60000))));
        request.put("max_output_tokens", 4096);
        request.put("max_tokens", 1024);
        var answer = object(RepositoryFixture.response(RepositoryFixture.finalMessage(List.of())).orElseThrow());
        answer.put("usage", Map.of("input_tokens", 150000, "output_tokens", 13000,
                "input_tokens_details", Map.of("cached_tokens",11000),
                "output_tokens_details", Map.of("reasoning_tokens",9000)));
        when(provider.nativeResponse(any(),anyInt())).thenReturn(Optional.of(json(answer).getBytes(UTF_8)));
        exchange(request,200);
        exchange(request,200);
        var sent = org.mockito.ArgumentCaptor.forClass(byte[].class);
        verify(provider,times(2)).nativeResponse(sent.capture(),anyInt());
        verifyNoMoreInteractions(provider);
        for (var payload:sent.getAllValues())
            assertThat(object(payload)).doesNotContainKeys("max_output_tokens","max_tokens","tool_choice");
        assertThat(rows).containsExactly(
                new RepositoryTurn.Usage(1,(String)answer.get("model"),150000,13000,11000,9000,true),
                new RepositoryTurn.Usage(2,(String)answer.get("model"),150000,13000,11000,9000,true));
        assertThat(turn.outputTokens()).isEqualTo(26000);
        turn.verify("{\"findings\":[]}");
    }

    @Test
    void trackingRecordsIncompleteUsageButRejectsReplayRevocationAndExpiredTurns() throws Exception {
        var rows = new ArrayList<RepositoryTurn.Usage>();
        var budget = ReviewProperties.RepositoryBudget.EXTENDED.track(CodexReadiness.MODEL,rows::add);
        long until = System.nanoTime()+TimeUnit.MINUTES.toNanos(2);
        assertThatThrownBy(() -> new RepositoryTurn(provider, () -> true, until, budget, false, false))
                .isInstanceOf(RuntimeException.class);
        turn = new RepositoryTurn(provider, () -> false, until, budget, true, true);
        exchange(nativeRequest(),400);
        turn = new RepositoryTurn(provider, () -> true, System.nanoTime(), budget, false, true);
        exchange(nativeRequest(),400);
        verifyNoInteractions(provider);
        turn = new RepositoryTurn(provider, () -> active, until, budget, true, true);
        var answer = object(RepositoryFixture.response(RepositoryFixture.finalMessage(List.of())).orElseThrow());
        answer.put("usage",Map.of("input_tokens",500,"output_tokens",9000));
        answer.put("status","incomplete");
        answer.put("incomplete_details",Map.of("reason","max_output_tokens"));
        when(provider.nativeResponse(any(),anyInt())).thenReturn(Optional.of(json(answer).getBytes(UTF_8)));
        exchange(nativeRequest(),400);
        assertThat(turn.rejection()).isEqualTo(RepositoryTurn.Rejection.OUTPUT_LIMIT);
        exchange(nativeRequest(),400);
        verify(provider).nativeResponse(any(),anyInt());
        assertThat(rows).containsExactly(new RepositoryTurn.Usage(1,(String)answer.get("model"),500,9000,null,null,false));
    }

    @Test
    void trackingRejectsMalformedAccountingAndFailsClosedOnWriteFailure() throws Exception {
        var answer = object(RepositoryFixture.response(RepositoryFixture.finalMessage(List.of())).orElseThrow());
        var rows = new ArrayList<RepositoryTurn.Usage>();
        var budget = ReviewProperties.RepositoryBudget.EXTENDED.track(CodexReadiness.MODEL,rows::add);
        long until = System.nanoTime()+TimeUnit.MINUTES.toNanos(2);
        turn = new RepositoryTurn(provider, () -> true, until, budget, false, true);
        answer.put("usage",Map.of("input_tokens",100,"output_tokens",50,
                "input_tokens_details",Map.of("cached_tokens",101)));
        when(provider.nativeResponse(any(),anyInt())).thenReturn(Optional.of(json(answer).getBytes(UTF_8)),
                RepositoryFixture.response(RepositoryFixture.finalMessage(List.of())));
        exchange(nativeRequest(),400);
        assertThat(turn.rejection()).isEqualTo(RepositoryTurn.Rejection.INPUT_USAGE);
        assertThat(rows).isEmpty();
        turn = new RepositoryTurn(provider, () -> true, until,
                budget.track(CodexReadiness.MODEL,usage -> { throw conflict(); }), false, true);
        exchange(nativeRequest(),400);
        exchange(nativeRequest(),400);
        verify(provider,times(2)).nativeResponse(any(),anyInt());
        assertThatThrownBy(() -> turn.verify("{\"findings\":[]}")).isInstanceOf(RuntimeException.class);
    }

    @Test
    void longDiscoveryPromptKeepsNormalLimitWithoutExtraProviderRequests() throws Exception {
        turn = new RepositoryTurn(provider, () -> active, System.nanoTime()+TimeUnit.MINUTES.toNanos(2),
                ReviewProperties.RepositoryBudget.EXTENDED, false, true);
        var request = nativeRequest();
        request.put("input",List.of(Map.of("role","user","content","history ".repeat(18000))));
        when(provider.nativeResponse(any(),anyInt())).thenReturn(RepositoryFixture.response(RepositoryFixture.finalMessage(List.of())));
        exchange(request,200);
        var sent = org.mockito.ArgumentCaptor.forClass(byte[].class);
        verify(provider).nativeResponse(sent.capture(),anyInt());
        verifyNoMoreInteractions(provider);
        assertThat(object(sent.getValue())).containsEntry("max_output_tokens",4096);
        turn.verify("{\"findings\":[]}");
    }

    @Test
    void discoveryDoesNotSpendTheCorrectionReserveOrExceedTheGrant() throws Exception {
        turn = new RepositoryTurn(provider, () -> active, System.nanoTime()+TimeUnit.MINUTES.toNanos(2),
                ReviewProperties.RepositoryBudget.EXTENDED, false, true);
        var inspect = object(RepositoryFixture.response(RepositoryFixture.command("call_1","ls")).orElseThrow());
        inspect.put("usage", Map.of("input_tokens", 120000, "output_tokens", 1000));
        var over = object(RepositoryFixture.response(RepositoryFixture.finalMessage(List.of())).orElseThrow());
        over.put("usage",Map.of("input_tokens", 274000, "output_tokens", 1));
        when(provider.nativeResponse(any(),anyInt())).thenReturn(Optional.of(json(inspect).getBytes(UTF_8)),
                Optional.of(json(over).getBytes(UTF_8)));
        exchange(nativeRequest(),200);
        exchange(nativeRequest(),400);
        assertThat(turn.rejection()).isEqualTo(RepositoryTurn.Rejection.RESERVATION);
        var sent = org.mockito.ArgumentCaptor.forClass(byte[].class);
        verify(provider,times(2)).nativeResponse(sent.capture(),anyInt());
        assertThat(object(sent.getAllValues().getFirst())).containsEntry("max_output_tokens",8192);
        assertThat(object(sent.getValue())).containsEntry("max_output_tokens",4096).containsEntry("tool_choice","none");
        assertThat(turn.inputTokens()).isEqualTo(120000);
    }

    @ParameterizedTest
    @CsvSource({"OUTPUT_LIMIT", "INCOMPLETE", "STATUS", "PROVIDER_ERROR", "MODEL", "INPUT_USAGE",
            "OUTPUT_USAGE", "EXCESS_OUTPUT", "RESERVATION", "INACTIVE", "EMPTY_OUTPUT"})
    void rejectedResponseLeavesOnlyClosedDiagnosticsAndNeverReplays(RepositoryTurn.Rejection reason) throws Exception {
        var answer = object(RepositoryFixture.response(RepositoryFixture.finalMessage(List.of())).orElseThrow());
        switch (reason) {
            case OUTPUT_LIMIT, INCOMPLETE -> {
                answer.put("status","incomplete");
                answer.put("incomplete_details",Map.of("reason", reason == RepositoryTurn.Rejection.OUTPUT_LIMIT
                        ? "max_output_tokens" : "untrusted detail"));
            }
            case STATUS -> answer.put("status","failed");
            case PROVIDER_ERROR -> answer.put("error","untrusted error");
            case MODEL -> answer.remove("model");
            case INPUT_USAGE -> answer.remove("usage");
            case OUTPUT_USAGE -> answer.put("usage",Map.of("input_tokens",100,"output_tokens",0));
            case EXCESS_OUTPUT -> answer.put("usage",Map.of("input_tokens",100,"output_tokens",4097));
            case RESERVATION -> answer.put("usage",Map.of("input_tokens",200000,"output_tokens",1));
            case EMPTY_OUTPUT -> answer.put("output",List.of());
            case INACTIVE -> { /* revoke after dispatch */ }
        }
        when(provider.nativeResponse(any(),anyInt())).thenAnswer(call -> {
            if (reason == RepositoryTurn.Rejection.INACTIVE) active = false;
            return Optional.of(json(answer).getBytes(UTF_8));
        });
        assertThat(exchange(nativeRequest(),400)).isEmpty();
        assertThat(turn.rejection()).isEqualTo(reason);
        assertThat(turn.inputTokens()).isZero();
        assertThat(turn.outputTokens()).isZero();
        assertThat(exchange(nativeRequest(),400)).isEmpty();
        verify(provider).nativeResponse(any(),anyInt());
        assertThatThrownBy(() -> turn.verify("{\"findings\":[]}")).isInstanceOf(RuntimeException.class);
    }

    @Test
    void reservesAnAnswerInTheOriginalThreadBeforeSpendingTheLastCallOnExploration() throws Exception {
        turn = new RepositoryTurn(provider, () -> active, System.nanoTime()+TimeUnit.SECONDS.toNanos(24));
        var call = RepositoryFixture.command("call_1","cat src/module.ts");
        when(provider.nativeResponse(any(),anyInt())).thenReturn(RepositoryFixture.response(call),
                RepositoryFixture.response(RepositoryFixture.finalMessage(List.of())));
        var request = nativeRequest();
        request.put("instructions", "Retain original instructions.");
        exchange(request,200);
        exchange(request,200);
        turn.verify("{\"findings\":[]}");
        var sent = org.mockito.ArgumentCaptor.forClass(byte[].class);
        verify(provider,times(2)).nativeResponse(sent.capture(),anyInt());
        assertThat(object(sent.getAllValues().getFirst())).doesNotContainKey("tool_choice");
        var last = object(sent.getValue());
        assertThat(last).containsEntry("tool_choice","none").containsEntry("input",request.get("input"));
        assertThat((String)last.get("instructions")).startsWith("Retain original instructions.");
    }

    private Map<String,Object> nativeRequest() {
        return new HashMap<>(Map.of("model",CodexReadiness.MODEL,"store",false,"stream",true,
                "tools",List.of(Map.of("type","function","name","exec_command")),
                "input",List.of(Map.of("role","user","content","review"),
                        Map.of("type","function_call_output","call_id","call","output","read data")),
                "reasoning",Map.of("effort","medium")));
    }

    private String exchange(Map<String,Object> request, int expected) throws IOException {
        var exchange = mock(HttpExchange.class);
        var headers = new Headers();
        headers.set("Authorization","Bearer " + turn.token);
        when(exchange.getRequestMethod()).thenReturn("POST");
        when(exchange.getRequestURI()).thenReturn(URI.create("/v1/responses"));
        when(exchange.getRequestHeaders()).thenReturn(headers);
        when(exchange.getResponseHeaders()).thenReturn(new Headers());
        when(exchange.getResponseCode()).thenReturn(-1);
        when(exchange.getRequestBody()).thenReturn(new ByteArrayInputStream(json(request).getBytes(UTF_8)));
        var stream=new ByteArrayOutputStream();
        when(exchange.getResponseBody()).thenReturn(stream);
        turn.handle(exchange);
        verify(exchange).sendResponseHeaders(eq(expected),anyLong());
        return stream.toString(UTF_8);
    }

    @Test
    void keepsNativeToolAndHistoryWithoutRewritingOrCountingFileReads() throws Exception {
        var call = RepositoryFixture.command("call_1","cat src/module.ts");
        when(provider.nativeResponse(any(),anyInt())).thenReturn(RepositoryFixture.response(call),
                RepositoryFixture.response(RepositoryFixture.finalMessage(List.of())));
        var request = nativeRequest();
        assertThat(exchange(request,200)).contains("exec_command","response.completed");
        assertThat(exchange(request,200)).contains("findings");
        turn.verify("{\"findings\":[]}");
        assertThatThrownBy(()->turn.verify("changed")).isInstanceOf(RuntimeException.class);
        var sent = org.mockito.ArgumentCaptor.forClass(byte[].class);
        verify(provider,times(2)).nativeResponse(sent.capture(),anyInt());
        var wire = object(sent.getValue());
        for (var key : List.of("input","tools","reasoning","store"))
            assertThat(wire.get(key)).isEqualTo(request.get(key));
        assertThat(turn.inputTokens()).isEqualTo(2200);
        assertThat(turn.outputTokens()).isEqualTo(160);
        active = false;
        assertThatThrownBy(()->turn.verify("{\"findings\":[]}")).isInstanceOf(RuntimeException.class);
    }

    @Test
    void paidCallMustFitBeforeDispatchAndUsesPriorUsage() throws Exception {
        var big = object(RepositoryFixture.response(RepositoryFixture.command("call_1","ls")).orElseThrow());
        big.put("usage",Map.of("input_tokens",121000,"output_tokens",1800));
        when(provider.nativeResponse(any(),anyInt())).thenReturn(Optional.of(json(big).getBytes(UTF_8)));
        exchange(nativeRequest(),200);
        exchange(nativeRequest(),400);
        verify(provider).nativeResponse(any(),anyInt());
    }

    @Test
    void largeNativeHistoryUsesMeasuredTokenCountBeforeDenyingBudget() throws Exception {
        var request = nativeRequest();
        request.put("input",List.of(Map.of("role","user","content","history ".repeat(17000))));
        when(provider.nativeTokenCount(any(),anyInt())).thenReturn(Optional.of(
                json(Map.of("object","response.input_tokens","input_tokens",17002)).getBytes(UTF_8)));
        when(provider.nativeResponse(any(),anyInt())).thenReturn(RepositoryFixture.response(RepositoryFixture.finalMessage(List.of())));
        exchange(request,200);
        verify(provider).nativeTokenCount(any(),anyInt());
        verify(provider).nativeResponse(any(),anyInt());
    }

    @Test
    void failedResponseCannotBeReplayedOrCommitted() throws Exception {
        when(provider.nativeResponse(any(),anyInt())).thenReturn(Optional.empty());
        exchange(nativeRequest(),400);
        exchange(nativeRequest(),400);
        verify(provider).nativeResponse(any(),anyInt());
        assertThatThrownBy(()->turn.verify("result")).isInstanceOf(RuntimeException.class);
    }

    @Test
    void invalidResponsesCannotEndTheTurn() throws Exception {
        var answer = object(RepositoryFixture.response(RepositoryFixture.finalMessage(List.of())).orElseThrow());
        answer.put("status","incomplete");
        when(provider.nativeResponse(any(),anyInt())).thenReturn(Optional.of(json(answer).getBytes(UTF_8)));
        assertThat(exchange(nativeRequest(),400)).isEmpty();
        assertThatThrownBy(()->turn.verify("{\"findings\":[]}")).isInstanceOf(RuntimeException.class);
    }

    @Test
    void revokedOrUnauthorizedRequestsNeverReachProvider() throws Exception {
        var body=nativeRequest();
        body.put("store",true);
        exchange(body,400);
        active=false;
        exchange(nativeRequest(),400);
        verifyNoInteractions(provider);
    }
}
