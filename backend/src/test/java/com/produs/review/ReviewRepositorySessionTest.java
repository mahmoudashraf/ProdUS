package com.produs.review;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.junit.jupiter.api.io.TempDir;

import java.nio.file.*;
import java.util.*;
import java.util.concurrent.atomic.AtomicInteger;

import static com.produs.review.CodexReadiness.*;
import static com.produs.review.ReviewJson.*;
import static java.nio.charset.StandardCharsets.UTF_8;
import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.*;

class ReviewRepositorySessionTest {
    static final String FULL_MAP="eb305c078bb85363adf23fac868dad8f8e88c7dd18420f77806f3d79cffbb3af";
    static final String MAP="76a7b5a19e2b88a01f7af07f8bb0940d543fc94bb849fcc09fefbb3629b3deaa";

    @Test
    void everyNonEmptySubsetRetainsItsExplicitOrderAndOnlyThoseTurns() {
        assertThat(ReviewPlan.stored(null)).isEqualTo(ReviewPlan.approved(null, true));
        assertThat(ReviewPlan.stored(null).areas()).containsExactly("PERFORMANCE", "RELIABILITY");
        assertThat(ReviewPlan.SUPPORTED).containsExactly("PERFORMANCE", "RELIABILITY", "MAINTAINABILITY",
                "DEVOPS", "ARCHITECTURE", "CONTROLS");
        for (int mask = 1; mask < 64; mask++) {
            var areas = new ArrayList<String>();
            for (int i = 5; i >= 0; i--) if ((mask & (1 << i)) != 0) areas.add(ReviewPlan.SUPPORTED.get(i));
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

    @Test void verifiesReleaseAndInstalledMethod(@TempDir Path home) throws Exception {
        assertThat(hash(PhaseMethod.canonical())).isEqualTo(FULL_MAP);
        assertThat(PhaseMethod.check(FULL_MAP)).isEqualTo(FULL_MAP);
        assertThat(PhaseMethod.areas(FULL_MAP)).containsExactlyElementsOf(ReviewPlan.SUPPORTED);
        assertThat(PhaseMethod.areas(MAP)).containsExactly("PERFORMANCE", "RELIABILITY");
        assertThat(PhaseMethod.select(FULL_MAP, "OVERVIEW")).isNull();
        assertThatThrownBy(() -> PhaseMethod.select(MAP, "DEVOPS")).hasMessageContaining("403");
        assertThatThrownBy(() -> PhaseMethod.select(null, "CONTROLS")).hasMessageContaining("403");
        assertThat(PhaseMethod.check(MAP)).isEqualTo(MAP);
        assertThat(PhaseMethod.check(null)).isNull();
        assertThat(PhaseMethod.select("", "RELIABILITY")).isNull();
        assertThatThrownBy(()->PhaseMethod.check("79f5ca33266d19f3648b82b79c450c1678917f5e17a423d0d85e5ad07303a487"))
                .isInstanceOf(RuntimeException.class);
        assertThatThrownBy(()->PhaseMethod.check("0".repeat(64))).isInstanceOf(RuntimeException.class);
        assertThatThrownBy(()->PhaseMethod.select(MAP,"UNKNOWN")).isInstanceOf(RuntimeException.class);
        var skill=PhaseMethod.select(MAP,"PERFORMANCE");
        var file=Path.of(skill.input(home).get("path"));
        Files.writeString(file,"changed");
        assertThatThrownBy(()->skill.input(home)).isInstanceOf(RuntimeException.class);
    }
    @Test
    @EnabledIfEnvironmentVariable(named="PRODUS_TEST_CODEX_BIN",matches=".+")
    void codexDrivesApprovedReadsAcrossResumedTurns(@TempDir Path root) throws Exception {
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
                boolean expected = attempt>3 && method.phase().equals(attempt<=6?"PERFORMANCE":"RELIABILITY");
                assertThat(current.contains("name: " + method.name())).isEqualTo(expected);
            }
            if (attempt>3) assertThat(bodyText).contains("brain-directive-0","export const show");
            return repo.respond(bytes,attempt);
        });
        UUID thread = null;
        var job = UUID.randomUUID();
        var history = new ArrayList<Turn>();
        var ids = List.of(target.source().repositoryId());
        for (String topic : List.of("OVERVIEW","PERFORMANCE","RELIABILITY")) {
            var session = new CodexSession(Path.of(System.getenv("PRODUS_TEST_CODEX_BIN")),homes);
            var checkout = new RepositoryCheckout(target,homes,null,repo.path());
            var runner = new RepositoryReadiness(target,session,provider,checkout);
            String instruction = "brain-directive-"+history.size();
            var task = new Task(job,thread,topic,history,ids,ids,instruction,ReviewPlan.LEGACY,MAP);
            var result = runner.review(task,()->true).orElseThrow();
            if (thread!=null) assertThat(result.thread()).isEqualTo(thread);
            thread = result.thread();
            assertThat(result.inputTokens()).isEqualTo(3300);
            assertThat(result.outputTokens()).isEqualTo(240);
            assertThat(result.finding()).contains(topic).doesNotContain("brain-directive","never-send","data.readAll","rejected draft");
            history.add(new Turn(topic,result.finding(),instruction));
        }
        assertThat(requests.get()).isEqualTo(9);
        try (var paths = Files.list(homes)) { assertThat(paths.count()).isZero(); }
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
