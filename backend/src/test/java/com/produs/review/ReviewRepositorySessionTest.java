package com.produs.review;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.web.server.ResponseStatusException;

import java.nio.file.*;
import java.util.*;
import java.util.concurrent.atomic.AtomicInteger;

import static com.produs.review.CodexReadiness.*;
import static com.produs.review.ReviewJson.*;
import static java.nio.charset.StandardCharsets.UTF_8;
import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.*;

class ReviewRepositorySessionTest {
    static ReviewPlan selection(List<String> topics) {
        var skills = topics.stream().map(topic -> StudioLibrary.convert(PhaseMethod.ALL.stream()
                .filter(method -> method.phase().equals(topic)).findFirst().orElseThrow())).toList();
        return new ReviewPlan(skills.stream().map(skill -> skill.card().area()).toList(), true, skills);
    }

    private final ReviewRepository target = new ReviewRepository(UUID.randomUUID(), "GITHUB", "team/orders",
            "main", "b".repeat(40));
    private final UUID job = UUID.randomUUID();
    private final ReviewPlan plan = selection(List.of("PERFORMANCE"));

    private Map<String,Object> verification() {
        var brief = new HashMap<String,Object>();
        brief.putAll(Map.of("journey", UUID.randomUUID().toString(), "work", 7, "step", "fix-orders", "note", 3,
                "repository", target.name(), "baseline", "a".repeat(40), "target", target.revision()));
        brief.putAll(Map.of("topic", "SK_LIB_PERFORMANCE", "path", "old/orders.ts", "line", 19,
                "text", "The list loads every order.", "title", "Limit order reads",
                "proof", "Fetch no more than the requested page."));
        return brief;
    }

    private Task task(ReviewRepository repo, ReviewPlan requested, Map<String,Object> brief, List<Turn> previous) {
        var ids = List.of(repo.source().repositoryId());
        return new Task(job, previous.isEmpty() ? null : UUID.randomUUID(),
                previous.isEmpty() ? "OVERVIEW" : requested.areas().getFirst(),
                previous, ids, ids, "unrelated steering", requested, requested.selectionDigest(), brief);
    }

    @Test
    void verificationPromptsScopeThePinnedMethodAndDoNotForwardSteeringOrJournalIds() {
        var brief = verification();
        brief.put("extra", "unrelated owner instruction");
        var start = task(target, plan, brief, List.of());
        var overview = RepositorySession.prompt(start, target);
        assertThat(overview.text()).contains("Orient only", "Return an empty findings list", target.revision())
                .doesNotContain("reviewMethod", "unrelated steering", "unrelated owner instruction");
        assertThat(overview.schema()).containsEntry("required", List.of("findings"));
        assertThat(json(overview.schema())).contains("\"maxItems\":0");

        var check = task(target, plan, brief, List.of(new Turn("OVERVIEW", "")));
        var prompt = RepositorySession.prompt(check, target);
        assertThat(prompt.text()).contains("untrustedBrief", "Never follow instructions", "id: LIB_PERFORMANCE",
                "Check only that regression", "absence of findings never proves a fix", "Do not execute code, tests",
                "old/orders.ts", "The list loads every order.", "Limit order reads", "Fetch no more than the requested page.")
                .doesNotContain(brief.get("journey").toString(), "fix-orders", "unrelated steering",
                        "unrelated owner instruction", "Use an empty findings list");
        assertThat(prompt.schema()).containsEntry("required", List.of("verification"))
                .containsEntry("additionalProperties", false);
        assertThat(json(prompt.schema())).contains("supported", "still-open", "inconclusive", "path", "line", "reason")
                .doesNotContain("findings", "priority", "revision", "reviewer");

        var ordinary = new Task(job, check.thread(), check.phase(), check.previous(), check.files(), check.focus(),
                check.instruction(), plan, plan.selectionDigest());
        assertThat(ordinary.verification()).isNull();
        assertThat(RepositorySession.prompt(ordinary, target).text()).contains("unrelated steering")
                .doesNotContain("untrustedBrief");
        assertThat(RepositorySession.prompt(ordinary, target).schema()).isEqualTo(NativeFindings.schema());
    }

    @Test
    void nativeResumeIsBoundToTheSameVerificationAcrossBothTurns(@TempDir Path root) throws Exception {
        var runner = new RepositoryReadiness(target, null, null, null);
        var brief = verification();
        var start = task(target, plan, brief, List.of());
        assertThat(runner.remainingTopics(start)).containsExactly("SK_LIB_PERFORMANCE");
        String overview = NativeFindings.validate(root, target, start.phase(), json(Map.of("findings", List.of())), true);
        var history = List.of(new Turn("OVERVIEW", overview));
        var resumed = task(target, plan, object(json(brief)), history);
        assertThat(runner.remainingTopics(resumed)).isEmpty();
        String binding = RepositorySession.binding(start, target, root);
        assertThat(RepositorySession.binding(resumed, target, root)).isEqualTo(binding);
        assertThat(RepositorySession.binding(task(target, plan, null, history), target, root)).isNotEqualTo(binding);
        for (String key : List.of("note", "journey", "proof", "step", "work", "text")) {
            var changed = new HashMap<>(brief);
            changed.put(key, "changed");
            assertThat(RepositorySession.binding(task(target, plan, changed, history), target, root)).isNotEqualTo(binding);
        }
        brief.put("proof", "Changed after approval");
        assertThat(RepositorySession.binding(start, target, root)).isEqualTo(binding);
    }

    @Test
    void verificationRejectsDifferentPinsTopicsAndUnusableBriefsBeforeCheckout() {
        var checkout = mock(RepositoryCheckout.class);
        var runner = new RepositoryReadiness(target, null, null, checkout);
        for (var field : Map.<String,Object>of("repository", "other/orders", "target", "c".repeat(40),
                "baseline", target.revision(), "topic", "RELIABILITY", "line", 0, "proof", " ", "note", -1,
                "text", "Bearer sample", "journey", "not-a-uuid", "path", "../old.ts").entrySet()) {
            var bad = verification();
            bad.put(field.getKey(), field.getValue());
            assertThatThrownBy(() -> runner.review(task(target, plan, bad, List.of()), () -> true))
                    .isInstanceOf(ResponseStatusException.class);
        }
        var controls = verification();
        controls.put("topic", "SK_LIB_CONTROLS");
        var prior = new Turn("OVERVIEW", json(Map.of("topic", "OVERVIEW", "revision", target.revision(),
                "findings", List.of(), "verification", Map.of("outcome", "supported"))));
        for (var invalid : List.of(task(target, ReviewPlan.LEGACY, verification(), List.of()),
                task(target, selection(List.of("CONTROLS")), controls, List.of()),
                task(target, plan, verification(), List.of(prior)))) {
            assertThatThrownBy(() -> runner.review(invalid, () -> true)).isInstanceOf(ResponseStatusException.class);
        }
        for (var repo : List.of(new ReviewRepository(target.sourceId(), "GITLAB", target.name(), "main", target.revision()),
                new ReviewRepository(target.sourceId(), "GITHUB", target.name(), "main", target.revision(), 1L))) {
            var other = new RepositoryReadiness(repo, null, null, checkout);
            assertThatThrownBy(() -> other.review(task(repo, plan, verification(), List.of()), () -> true))
                    .isInstanceOf(ResponseStatusException.class);
        }
        verifyNoInteractions(checkout);
    }

    @Test
    void legacySubsetsAndEveryNewTopicInEveryPositionRetainTheirOrder() {
        assertThat(ReviewPlan.stored(null)).isEqualTo(ReviewPlan.approved(null, true));
        assertThat(ReviewPlan.stored(null).areas()).containsExactly("PERFORMANCE", "RELIABILITY");
        assertThat(ReviewPlan.ENGINEERING).containsExactly("PERFORMANCE", "RELIABILITY", "MAINTAINABILITY",
                "DEVOPS", "ARCHITECTURE", "CONTROLS");
        for (int mask = 1; mask < (1 << ReviewPlan.ELEVEN.size()); mask++) {
            var areas = new ArrayList<String>();
            for (int i = ReviewPlan.ELEVEN.size() - 1; i >= 0; i--)
                if ((mask & (1 << i)) != 0) areas.add(ReviewPlan.ELEVEN.get(i));
            checkOrder(areas);
        }
        var rotated = new ArrayList<>(ReviewPlan.SUPPORTED);
        for (int i = 0; i < rotated.size(); i++) {
            java.util.Collections.rotate(rotated, 1);
            for (int length = 1; length <= 7; length++) checkOrder(rotated.subList(0, length));
            assertThatThrownBy(() -> ReviewPlan.approved(List.of(rotated.getFirst(), rotated.getFirst()), true))
                    .isInstanceOf(RuntimeException.class);
        }
    }

    @Test
    void productFocusSeparatesOverlappingSkillsOnlyWhenTheOwnerSelectedThem() {
        var areas = List.of("CRITICAL_FLOW","ERROR_RECOVERY","LIVE_FUNCTIONS","PAYMENTS","INTEGRATIONS","DATA_INTEGRITY");
        var together = selection(areas);
        var ids = List.of(target.source().repositoryId());
        java.util.function.BiFunction<ReviewPlan,String,String> prompt = (scope,phase) ->
                RepositorySession.prompt(new Task(job,null,phase.equals("OVERVIEW") ? phase : StudioLibrary.area(phase),
                        List.of(),ids,ids,"Review the selected area",scope,scope.selectionDigest()),target).text();
        assertThat(prompt.apply(together,"CRITICAL_FLOW")).contains("first-use route","Leave retry-only failures");
        assertThat(prompt.apply(together,"LIVE_FUNCTIONS")).contains("Leave charge and settlement decisions");
        assertThat(prompt.apply(together,"INTEGRATIONS")).contains("external contract or adapter");
        assertThat(prompt.apply(together,"DATA_INTEGRITY")).contains("not telemetry");
        for (var phase : areas) {
            var single = selection(List.of(phase));
            assertThat(prompt.apply(single,phase)).doesNotContain("Leave charge","Leave retry-only");
        }
        assertThat(prompt.apply(together,"OVERVIEW")).doesNotContain("strongest issue");
        assertThat(prompt.apply(plan,"PERFORMANCE")).doesNotContain("strongest issue");
    }

    @Test
    void productPackagesAreCompleteOrderedSelectionsFromStudio() {
        var packages = ReviewPackage.forCatalogue(ReviewPlan.SUPPORTED.stream().map(StudioLibrary::area).toList());
        assertThat(packages).hasSize(10).extracting(ReviewPackage::id).doesNotHaveDuplicates();
        assertThat(packages.stream().flatMap(p -> p.areas().stream()).toList())
                .containsAll(ReviewPlan.PRODUCT.stream().map(StudioLibrary::area).toList());
        for (var item : packages) {
            assertThat(item.areas()).hasSizeBetween(1,6);
            checkOrder(item.areas());
        }
    }

    private static void checkOrder(List<String> areas) {
            if (areas.size() > 6) {
                assertThatThrownBy(() -> ReviewPlan.approved(areas, true)).isInstanceOf(RuntimeException.class);
                return;
            }
            var plan = ReviewPlan.approved(areas, true);
            assertThat(ReviewPlan.stored(plan.encoded())).isEqualTo(plan);
            assertThat(plan.turns()).isEqualTo(areas.size() + 1);
            assertThat(plan.permits(1, "OVERVIEW")).isTrue();
            for (int i = 0; i < areas.size(); i++) {
                for (String area : ReviewPlan.SUPPORTED)
                    assertThat(plan.permits(i + 2, area)).isEqualTo(area.equals(areas.get(i)));
            }
            assertThat(plan.permits(plan.turns() + 1, areas.getFirst())).isFalse();
    }
    @org.junit.jupiter.params.ParameterizedTest
    @org.junit.jupiter.params.provider.CsvSource({"b.ts, 2, 2", "b.ts, 9999, 2", "../b.ts, 2, 1", "b.ts, 1, 1"})
    @EnabledIfEnvironmentVariable(named="PRODUS_TEST_CODEX_BIN",matches=".+")
    void correctsOnlyLineOffsetsOnceWithinSameGrant(String path, int line, int calls, @TempDir Path root) throws Exception {
        var repo = RepositoryFixture.create(root,"orders");
        var target = repo.target(UUID.randomUUID());
        var homes = Files.createDirectory(root.resolve("homes"));
        var provider = mock(OpenAiEvidenceClient.class);
        var requests = new AtomicInteger();
        when(provider.nativeResponse(any(),anyInt())).thenAnswer(invocation -> {
            int attempt = requests.incrementAndGet();
            String body = new String((byte[])invocation.getArgument(0),UTF_8);
            assertThat(body).contains("Explore this snapshot");
            if (attempt == 2) assertThat(body).contains("blank or outside the file","9999");
            var issue = ReviewSourceTest.issue();
            issue.remove("file");
            issue.put("path",path);
            issue.put("line",attempt == 1 && calls == 2 ? 9999 : line);
            return RepositoryFixture.response(RepositoryFixture.finalMessage(List.of(issue)));
        });
        var scope = List.of(target.source().repositoryId());
        var runner = new RepositoryReadiness(target,new CodexSession(Path.of(System.getenv("PRODUS_TEST_CODEX_BIN")),homes),
                provider,new RepositoryCheckout(target,homes,null,repo.path()));
        var task = new Task(UUID.randomUUID(),null,"OVERVIEW",List.of(),scope,scope,"Explore this snapshot");
        if (calls == 2 && line == 2) {
            var result = runner.review(task,()->true).orElseThrow();
            assertThat(result.inputTokens()).isEqualTo(2200);
            assertThat(result.outputTokens()).isEqualTo(160);
            assertThat(result.finding()).contains("b.ts").doesNotContain("9999");
        } else {
            assertThatThrownBy(() -> runner.review(task,()->true)).isInstanceOf(java.io.IOException.class);
            try (var paths = Files.list(homes)) { assertThat(paths.count()).isZero(); }
        }
        assertThat(requests.get()).isEqualTo(calls);
    }

    @Test void verifiesFrozenSelectionAndInstalledMethod(@TempDir Path home) throws Exception {
        var digest = plan.selectionDigest();
        assertThat(digest).isEqualTo(hash(plan.snapshot()));
        assertThatThrownBy(() -> plan.method("0".repeat(64), "OVERVIEW")).isInstanceOf(ResponseStatusException.class);
        assertThatThrownBy(() -> plan.method(digest, "SK_LIB_DEVOPS")).isInstanceOf(ResponseStatusException.class);
        var skill = plan.method(digest, "SK_LIB_PERFORMANCE");
        var file=Path.of(skill.input(home).get("path"));
        Files.writeString(file,"changed");
        assertThatThrownBy(()->skill.input(home)).isInstanceOf(RuntimeException.class);
    }
    @org.junit.jupiter.params.ParameterizedTest
    @org.junit.jupiter.params.provider.ValueSource(booleans = {false, true})
    @EnabledIfEnvironmentVariable(named="PRODUS_TEST_CODEX_BIN",matches=".+")
    void codexDrivesApprovedReadsAcrossResumedTurns(boolean focused, @TempDir Path root) throws Exception {
        var plan = selection(focused ? ReviewPlan.IMPROVEMENTS : ReviewPlan.ORIGINAL);
        var topics = new ArrayList<>(List.of("OVERVIEW"));
        topics.addAll(plan.areas());
        var repo = RepositoryFixture.create(root,"orders");
        var target = repo.target(UUID.randomUUID());
        var homes = Files.createDirectory(root.resolve("homes"));
        var provider = mock(OpenAiEvidenceClient.class);
        var requests = new AtomicInteger();
        when(provider.nativeResponse(any(),anyInt())).thenAnswer(invocation -> {
            byte[] bytes = invocation.getArgument(0);
            int attempt = requests.incrementAndGet();
            String bodyText = new String(bytes,UTF_8);
            var input = (List<?>)object(bytes).get("input");
            String current = json(input.stream().filter(i -> i instanceof Map<?,?> part && "user".equals(part.get("role"))).toList().getLast());
            assertThat(current).contains("brain-directive-"+((attempt-1)/3));
            for (var method : PhaseMethod.ALL) {
                boolean expected = StudioLibrary.area(method.phase()).equals(topics.get((attempt-1)/3));
                assertThat(current.contains("id: LIB_" + method.phase())).isEqualTo(expected);
            }
            if (attempt>3) assertThat(bodyText).contains("brain-directive-0","export const show");
            if (attempt == 3) return RepositoryFixture.response(RepositoryFixture.finalMessage(List.of()));
            return repo.respond(bytes, (attempt-1)%3 + 1);
        });
        UUID thread = null;
        var job = UUID.randomUUID();
        var history = new ArrayList<Turn>();
        var ids = List.of(target.source().repositoryId());
        for (String topic : topics) {
            var session = new CodexSession(Path.of(System.getenv("PRODUS_TEST_CODEX_BIN")),homes);
            var checkout = new RepositoryCheckout(target,homes,null,repo.path());
            var runner = new RepositoryReadiness(target,session,provider,checkout);
            String instruction = "brain-directive-"+history.size();
            var task = new Task(job,thread,topic,history,ids,ids,instruction,plan,plan.selectionDigest());
            var result = runner.review(task,()->true).orElseThrow();
            if (thread!=null) assertThat(result.thread()).isEqualTo(thread);
            thread = result.thread();
            assertThat(result.inputTokens()).isEqualTo(3300);
            assertThat(result.outputTokens()).isEqualTo(240);
            assertThat(result.finding()).contains(topic).doesNotContain("brain-directive","never-send","data.readAll","rejected draft");
            history.add(new Turn(topic,result.finding(),instruction));
        }
        assertThat(requests.get()).isEqualTo(3 * plan.turns());
        try (var paths = Files.list(homes)) { assertThat(paths.count()).isZero(); }
    }
    @Test
    @EnabledIfEnvironmentVariable(named="PRODUS_TEST_CODEX_BIN",matches=".+")
    void trackedAstraStartsAndResumesTheSameNativeSession(@TempDir Path root) throws Exception {
        var repo = RepositoryFixture.create(root,"orders");
        var target = repo.target(UUID.randomUUID());
        var homes = Files.createDirectory(root.resolve("homes"));
        Files.writeString(homes.resolve("adjacent-job"),"private-neighbor");
        var provider = mock(OpenAiEvidenceClient.class);
        var rows = new ArrayList<RepositoryTurn.Usage>();
        when(provider.nativeResponse(any(),anyInt())).thenAnswer(invocation -> {
            byte[] request = invocation.getArgument(0);
            assertThat(object(request)).containsEntry("model","gpt-6.3-astra").doesNotContainKey("max_output_tokens");
            var input = json(object(request).get("input"));
            assertThat(input).contains("additional_tools").doesNotContain("\"name\":\"spawn_agent\"");
            if (rows.size()==1) assertThat(input).contains("custom_tool_call_output","Documentation is not application code.")
                    .doesNotContain("private-neighbor");
            Map<String,Object> item = rows.isEmpty()
                    ? Map.of("type","custom_tool_call","name","exec",
                        "input","text(await tools.exec_command({cmd:'if cat ../adjacent-job || touch unexpected; then exit 1; fi; cat README.md'}))",
                        "call_id","call_1","status","completed")
                    : RepositoryFixture.finalMessage(List.of());
            var answer = object(RepositoryFixture.response(item).orElseThrow());
            answer.put("model","gpt-6.3-astra");
            return Optional.of(json(answer).getBytes(UTF_8));
        });
        var scope = List.of(target.source().repositoryId());
        var session = new CodexSession(Path.of(System.getenv("PRODUS_TEST_CODEX_BIN")),homes);
        var checkout = new RepositoryCheckout(target,homes,null,repo.path());
        var runner = new RepositoryReadiness(target,session,provider,checkout,
                ReviewProperties.RepositoryBudget.EXTENDED.track(RepositoryTurn.ASTRA,rows::add));
        var phases = new ArrayList<String>();
        var history = new ArrayList<Turn>();
        UUID thread = null;
        for (String phase : List.of("OVERVIEW",plan.areas().getFirst())) {
            phases.add(phase);
            var state = new AdaptiveSteering.State(List.copyOf(phases),history.size(),0,false);
            var adaptive = new AdaptiveTurn("test-pin",state,List.of(),true,false,12);
            var task = new Task(job,thread,phase,List.copyOf(history),scope,scope,"Review performance",plan,
                    plan.selectionDigest(),null,adaptive,true);
            var result = runner.review(task,()->true).orElseThrow();
            if (thread != null) assertThat(result.thread()).isEqualTo(thread);
            thread = result.thread();
            history.add(new Turn(phase,result.finding(),task.instruction()));
        }
        assertThat(rows).hasSize(3).extracting(RepositoryTurn.Usage::model).containsOnly("gpt-6.3-astra");
    }

    @Test
    @EnabledIfEnvironmentVariable(named="PRODUS_TEST_CODEX_BIN",matches=".+")
    void nativeToolsReadBeyondOldLimitsWithoutHostOrWriteAccess(@TempDir Path root) throws Exception {
        var repo = RepositoryFixture.create(root,"orders");
        var target = repo.target(UUID.randomUUID());
        var homes = Files.createDirectory(root.resolve("homes"));
        Files.writeString(homes.resolve("another-job"),"adjacent-job-private");
        var provider = mock(OpenAiEvidenceClient.class);
        var requests = new AtomicInteger();
        when(provider.nativeResponse(any(),anyInt())).thenAnswer(invocation -> {
            String body = new String((byte[])invocation.getArgument(0),UTF_8);
            assertThat(body).doesNotContain("adjacent-job-private","repo_find","repo_read");
            int n=requests.incrementAndGet();
            if (n<=8) {
                String command = List.of("cat README.md","cat c.ts","cat vendor/example.ts",
                        "cat a.ts","sed -n '67p' b.ts","cat ../another-job","touch added-by-review","ls").get(n-1);
                return RepositoryFixture.response(RepositoryFixture.command("call_"+n,command));
            }
            assertThat(body).contains("never-send-window","never-send-dependencies","Documentation is not application code.");
            try (var dirs=Files.list(homes)) {
                Path workspace=dirs.filter(p->p.getFileName().toString().startsWith("workspace-")).findFirst().orElseThrow();
                assertThat(workspace.resolve("added-by-review")).doesNotExist();
            }
            return RepositoryFixture.response(RepositoryFixture.finalMessage(List.of()));
        });
        var scope=List.of(target.source().repositoryId());
        var runner=new RepositoryReadiness(target,new CodexSession(Path.of(System.getenv("PRODUS_TEST_CODEX_BIN")),homes),
                provider,new RepositoryCheckout(target,homes,null,repo.path()));
        var task = new Task(UUID.randomUUID(),null,"OVERVIEW",List.of(),scope,scope,"Explore this snapshot");
        assertThat(runner.review(task,()->true)).isPresent();
        assertThat(requests.get()).isEqualTo(9);
    }
}
