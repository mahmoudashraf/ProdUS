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
            int n = requests.incrementAndGet();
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
            var task = new Task(job,thread,topic,history,ids,ids,instruction);
            var result = runner.review(task,()->true).orElseThrow();
            if (thread!=null) assertThat(result.thread()).isEqualTo(thread);
            thread = result.thread();
            assertThat(result.inputTokens()).isEqualTo(3525);
            assertThat(result.outputTokens()).isEqualTo(280);
            assertThat(result.finding()).contains("c.ts","b.ts").doesNotContain("brain-directive","never-send","data.readAll");
            history.add(new Turn(topic,result.finding(),instruction));
        }
        assertThat(requests.get()).isEqualTo(12);
        try (var paths = Files.list(homes)) { assertThat(paths.count()).isZero(); }
    }
}
