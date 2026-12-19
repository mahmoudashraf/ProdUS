package com.produs.review;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import java.io.IOException;
import java.nio.file.Path;
import java.util.*;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.function.BooleanSupplier;

import static com.produs.review.ReviewJson.*;
import static java.nio.charset.StandardCharsets.UTF_8;
import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.*;

class RepositoryToolsTest {
    private final UUID job = UUID.randomUUID();
    private final BooleanSupplier active = () -> true;

    @Test
    void toolsHaveClosedRequiredInputsAndNoNamespace() {
        var tools = RepositoryExplorer.tools();
        assertThat(tools).extracting(t -> t.get("name")).containsExactly("repo_find","repo_read");
        for (var tool : tools) {
            assertThat(tool).containsOnlyKeys("name","description","inputSchema");
            var schema = object(json(tool.get("inputSchema")));
            var fields = tool.get("name").equals("repo_find") ? List.of("query","content") : List.of("path","startLine");
            assertThat(schema).containsEntry("type","object").containsEntry("additionalProperties",false)
                    .containsEntry("required",fields);
            assertThat(object(json(schema.get("properties"))).keySet()).containsExactlyInAnyOrderElementsOf(fields);
        }
    }

    @Test
    void emptyQuerySamplesFoldersAndNonemptyQueriesAreLiteral() throws IOException {
        var checkout = mock(RepositoryCheckout.class);
        var tree = new ArrayList<RepositoryCheckout.Blob>();
        for (int i=0;i<100;i++) tree.add(new RepositoryCheckout.Blob("app/" + "a".repeat(190) + i + ".ts","blob",512));
        tree.add(new RepositoryCheckout.Blob("lib/queue.ts","lib",32));
        tree.add(new RepositoryCheckout.Blob("worker/run.ts","worker",64));
        var explorer = new RepositoryExplorer(checkout,job,active,tree);
        tree.clear();
        var sample = explorer.call("repo_find",Map.of("query","","content",false));
        assertThat(sample).contains("app/","lib/queue.ts","worker/run.ts");
        assertThat(sample.getBytes(UTF_8).length).isLessThan(4096);
        assertThat(object(sample)).containsEntry("truncated",true);
        assertThat(object(explorer.call("repo_find",Map.of("query",".*","content",false))))
                .containsEntry("matches",List.of()).containsEntry("truncated",false);
        assertThat(explorer.hasReads()).isFalse();
        verifyNoInteractions(checkout);
    }

    @Test
    void onlyFilteredContentCanMatchAndOnlyReadLinesBecomeCitable(@TempDir Path root) throws Exception {
        var fixture = RepositoryFixture.create(root,"orders");
        var checkout = new RepositoryCheckout(fixture.target(UUID.randomUUID()),root,null,fixture.path());
        try {
            var explorer = new RepositoryExplorer(checkout,job,active,checkout.open(job,true,active));
            var hits = explorer.call("repo_find",Map.of("query","never-send","content",true));
            assertThat(hits).doesNotContain("never-send",root.toString(),"code");
            assertThat(object(hits)).containsEntry("matches",List.of(
                    Map.of("path","a.ts","line",1),Map.of("path","b.ts","line",67)));
            assertThat(object(explorer.call("repo_find",Map.of("query","readAll().slice(","content",true))))
                    .containsEntry("matches",List.of(Map.of("path","b.ts","line",2)));
            assertThat(explorer.hasReads()).isFalse();
            assertThat(object(explorer.call("repo_read",Map.of("path","c.ts","startLine",1)))).containsEntry("file",1);
            assertThat(object(explorer.call("repo_read",Map.of("path","b.ts","startLine",1)))).containsEntry("file",2);
            assertThat(explorer.files()).extracting(SourceReadiness.File::path).containsExactly("c.ts","b.ts");
            var file = explorer.files().getLast();
            assertThat(file.number()).isEqualTo(2);
            assertThat(file.lines().getFirst()).isEmpty();
            assertThat(file.lines().get(1)).contains("readAll");
            assertThat(file.lines().getLast()).isEmpty();
        } finally {
            checkout.remove(job);
        }
    }

    @Test
    void contentSearchStopsAtBothScanBoundsWithoutSpendingReads() throws IOException {
        for (int size : List.of(100,512 * 1024)) {
            var checkout = mock(RepositoryCheckout.class);
            var tree = new ArrayList<RepositoryCheckout.Blob>();
            for (int i=0;i<40;i++) tree.add(new RepositoryCheckout.Blob("src/File"+i+".java","blob"+i,size));
            var explorer = new RepositoryExplorer(checkout,job,active,tree);
            var result = explorer.call("repo_find",Map.of("query","missing","content",true));
            assertThat(object(result)).containsEntry("matches",List.of()).containsEntry("truncated",true);
            verify(checkout,times(size == 100 ? 32 : 2)).lines(eq(job),any(),eq(active));
            assertThat(explorer.hasReads()).isFalse();
            assertThat(explorer.canRead()).isTrue();
        }
    }

    @Test
    void invalidRequestsAndEmptyWindowsGiveBoundedFeedbackWithoutEchoingInput() throws IOException {
        var checkout = mock(RepositoryCheckout.class);
        var blob = new RepositoryCheckout.Blob("a.ts","blob",12);
        var explorer = new RepositoryExplorer(checkout,job,active,List.of(blob));
        for (String result : List.of(
                explorer.call("unknown",Map.of()),
                explorer.call("repo_find",Map.of("query","a")),
                explorer.call("repo_find",Map.of("query","","content",true)),
                explorer.call("repo_find",Map.of("query","a","content",false,"extra",1)),
                explorer.call("repo_read",Map.of("path","/outside/a.ts","startLine",1)),
                explorer.call("repo_read",Map.of("path","../outside/a.ts","startLine",1)),
                explorer.call("repo_read",Map.of("path","a.ts","startLine",0)),
                explorer.call("repo_read",Map.of("path","a.ts","startLine",1,"id",1)))) {
            assertThat(result).doesNotContain("outside").hasSizeLessThan(256);
            assertThat(object(result)).containsOnlyKeys("error");
        }
        verifyNoInteractions(checkout);
        when(checkout.lines(job,blob,active)).thenReturn(List.of(""," "));
        assertThat(object(explorer.call("repo_read",Map.of("path","a.ts","startLine",1)))).containsKey("error");
        assertThat(object(explorer.call("repo_read",Map.of("path","a.ts","startLine",Integer.MAX_VALUE))))
                .containsEntry("totalLines",2).containsKey("error");
        assertThat(explorer.hasReads()).isFalse();
        assertThat(explorer.canRead()).isTrue();
    }

    @Test
    void escapedUtf8WindowsStopAtWholeLinesAndShareOneFourReadBudget() throws IOException {
        var checkout = mock(RepositoryCheckout.class);
        var blob = new RepositoryCheckout.Blob("src/worker.ts","blob",200000);
        var line = "\"\\\t\u754c".repeat(120);
        when(checkout.lines(job,blob,active)).thenReturn(Collections.nCopies(150,line));
        var explorer = new RepositoryExplorer(checkout,job,active,List.of(blob));
        int start = 1, bytes = 0;
        for (int i=0;i<4;i++) {
            assertThat(explorer.canRead()).isTrue();
            var result = explorer.call("repo_read",Map.of("path",blob.path(),"startLine",start));
            assertThat(result.getBytes(UTF_8).length).isLessThan(4096);
            var window = object(result);
            assertThat(window).containsEntry("file",1);
            var code = (String)window.get("code");
            assertThat(code).startsWith(start + ": " + line + "\n");
            bytes += code.getBytes(UTF_8).length;
            start += (int)code.lines().count();
            assertThat(window).containsEntry("nextLine",start);
            assertThat(explorer.files().getFirst().lines().get(start-1)).isEmpty();
        }
        assertThat(bytes).isLessThanOrEqualTo(ReviewRepository.CODE_BYTES);
        assertThat(explorer.canRead()).isFalse();
        assertThat(object(explorer.call("repo_read",Map.of("path",blob.path(),"startLine",start)))).containsKey("error");
        verify(checkout,times(4)).lines(job,blob,active);
    }

    @Test
    void cancellationBlocksSearchAndDiscardsAnInFlightRead() throws IOException {
        var checkout = mock(RepositoryCheckout.class);
        var blob = new RepositoryCheckout.Blob("a.ts","blob",12);
        var running = new AtomicBoolean(true);
        BooleanSupplier current = running::get;
        var explorer = new RepositoryExplorer(checkout,job,current,List.of(blob));
        when(checkout.lines(job,blob,current)).thenAnswer(call -> {
            running.set(false);
            return List.of("run();");
        });
        assertThatThrownBy(() -> explorer.call("repo_read",Map.of("path","a.ts","startLine",1))).hasMessageContaining("403");
        assertThatThrownBy(() -> explorer.call("repo_find",Map.of("query","","content",false))).hasMessageContaining("403");
        assertThat(explorer.hasReads()).isFalse();
    }
}
