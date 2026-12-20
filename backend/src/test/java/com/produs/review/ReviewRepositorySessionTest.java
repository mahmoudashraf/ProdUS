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
    static final String MAP="9b53862d986b4e76df4dc2d4768e43a3aaa43cf085442ba4213058291c8fca4c";
    @Test void verifiesReleaseAndInstalledMethod(@TempDir Path home) throws Exception {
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
        when(provider.requestOnce(any(),anyInt())).thenAnswer(invocation -> {
            byte[] bytes = invocation.getArgument(0);
            String body = new String(bytes,UTF_8);
            int attempt = requests.incrementAndGet();
            String rules=(String)object(bytes).get("instructions");
            for (var method:PhaseMethod.ALL) {
                assertThat(rules.contains(method.instructions())).isEqualTo(attempt>5 &&
                        method.phase().equals(attempt<=9?"PERFORMANCE":"RELIABILITY"));
            }
            // The first final answer contains a source line. The real CLI must only see its replacement.
            assertThat(body).doesNotContain("rejected draft");
            if (attempt == 4) {
                var draft = ReviewSourceTest.issue();
                draft.remove("file");
                draft.remove("line");
                draft.put("citation","2:2");
                draft.put("reason","rejected draft: export const show = () => orders(); is the expression.");
                var answer = json(Map.of("findings",List.of(draft)));
                var message = Map.of("role","assistant","type","message","status","completed",
                        "content",List.of(Map.of("type","output_text","text",answer)));
                return Optional.of(json(Map.of("status","completed","model",MODEL,"output",List.of(message),
                        "usage",Map.of("input_tokens",1030,"output_tokens",95))).getBytes(UTF_8));
            }
            if (attempt == 5) {
                assertThat(object(bytes)).doesNotContainKeys("tools","tool_choice");
                assertThat(body).contains("paraphrase");
            }
            int n = attempt > 4 ? attempt-1 : attempt;
            int step = (n-1)/4;
            assertThat(body).contains("brain-directive-"+step).doesNotContain(homes.toString(),"never-send","CODEX_HOME");
            if ((n-1)%4==0) {
                var find = new HashMap<String,Object>(Map.of("type","function_call","call_id","call_find_"+step,
                        "name","repo_find","arguments",json(Map.of("query","c.ts","content",false))));
                if (step == 1) find.put("status",null);
                if (step == 2) find.put("status","completed");
                return Optional.of(json(Map.of("status","completed","model",MODEL,"output",List.of(find),
                        "usage",Map.of("input_tokens",225,"output_tokens",40))).getBytes(UTF_8));
            }
            assertThat(body).contains("c.ts","function_call_output");
            return repo.respond(bytes,n-step-1);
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
            assertThat(result.inputTokens()).isEqualTo(history.isEmpty() ? 4555 : 3525);
            assertThat(result.outputTokens()).isEqualTo(history.isEmpty() ? 375 : 280);
            assertThat(result.finding()).contains("c.ts","b.ts").doesNotContain("brain-directive","never-send","data.readAll","rejected draft");
            history.add(new Turn(topic,result.finding(),instruction));
        }
        assertThat(requests.get()).isEqualTo(13);
        try (var paths = Files.list(homes)) { assertThat(paths.count()).isZero(); }
    }
}
