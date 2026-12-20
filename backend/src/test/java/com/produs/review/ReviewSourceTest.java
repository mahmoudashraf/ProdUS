package com.produs.review;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.web.server.ResponseStatusException;

import java.io.*;
import java.nio.file.*;
import java.time.Instant;
import java.util.*;
import java.util.concurrent.TimeUnit;
import java.util.function.BooleanSupplier;

import static com.produs.review.ReviewJson.*;
import static java.nio.charset.StandardCharsets.UTF_8;
import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class ReviewSourceTest {
    @Test
    void exactPathReadsReachTheWholeSnapshotButNotPartialPaths() throws IOException {
        var tree = new ArrayList<RepositoryCheckout.Blob>();
        for (int i=0;i<400;i++) tree.add(new RepositoryCheckout.Blob("src/production/Service"+i+".java","blob",512));
        var checkout = mock(RepositoryCheckout.class);
        var job = UUID.randomUUID();
        BooleanSupplier active = () -> true;
        var last = tree.getLast();
        when(checkout.lines(job,last,active)).thenReturn(List.of("first();","last();"));
        var explorer = new RepositoryExplorer(checkout,job,active,tree);
        assertThat(object(explorer.call("repo_find",Map.of("query","Service399.java","content",false))))
                .containsEntry("matches",List.of(Map.of("path",last.path())));
        assertThat(object(explorer.call("repo_read",Map.of("path","Service399.java","startLine",2))))
                .containsKey("error");
        assertThat(explorer.hasReads()).isFalse();
        assertThat(object(explorer.call("repo_read",Map.of("path",last.path(),"startLine",2))))
                .containsEntry("file",1).containsEntry("path",last.path()).containsEntry("code","2: last();\n");
        assertThat(explorer.files().getFirst().lines()).containsExactly("","last();");
    }

    @Test
    void repositoryBindingCannotReuseAnExportOrMoveToAnotherCommit(@TempDir Path root) throws Exception {
        var repo = RepositoryFixture.create(root,"orders");
        var source = UUID.randomUUID();
        var target = repo.target(source);
        var moved = new ReviewRepository(source,target.provider(),target.name(),"main","a".repeat(40));
        assertThat(moved.source().repositoryId()).isNotEqualTo(target.source().repositoryId());
        var job = UUID.randomUUID();
        var bad = new RepositoryCheckout(moved, root, null,repo.path());
        assertThatThrownBy(() -> bad.open(job,true,()->true)).hasMessageContaining("403");
        bad.remove(job);
        assertThatThrownBy(() -> new ReviewRepository(source,"GITHUB","owner/../outside","main",repo.revision()))
                .isInstanceOf(ResponseStatusException.class);
        assertThatThrownBy(() -> new ReviewRepository(source,"GITHUB","owner/repo","--help",repo.revision()))
                .isInstanceOf(ResponseStatusException.class);
        var good = new RepositoryCheckout(target, root, null,repo.path());
        assertThatThrownBy(() -> good.open(job,true,()->false)).hasMessageContaining("403");
        var tree = good.open(job,true,()->true);
        assertThat(tree).extracting(RepositoryCheckout.Blob::path).containsExactly("a.ts","b.ts","c.ts");
        var explorer = new RepositoryExplorer(good,job,()->true,tree);
        assertThat(object(explorer.call("repo_read",Map.of("path","other.ts","startLine",1)))).containsKey("error");
        var window = explorer.call("repo_read",Map.of("path","b.ts","startLine",1));
        assertThat(window).doesNotContain("never-send").contains("2: export function orders","readAll");
        assertThat(object(window)).containsEntry("file",1).containsEntry("nextLine",61).containsEntry("totalLines",67);
        var issue = issue();
        for (int line : List.of(1,67)) {
            issue.put("line",line);
            assertThatThrownBy(() -> SourceReadiness.parse(new CodexReadiness.Answer(
                    json(Map.of("findings",List.of(issue))),10,10),"OVERVIEW",repo.revision(),explorer.files(),List.of(1)))
                    .hasMessageContaining("400");
        }
        var followUp = object(explorer.call("repo_read",Map.of("path","b.ts","startLine",67)));
        assertThat(followUp).containsEntry("file",1).doesNotContainKey("nextLine");
        assertThat(explorer.files().getFirst().lines().get(66)).startsWith("function unrequested");
        good.remove(job);
        assertThatThrownBy(() -> good.open(job,false,()->true)).hasMessageContaining("403");
    }

    @Test
    void repositoryPropertiesRequireAnIndependentPin() {
        var props = new ReviewProperties();
        props.setPilotId("pilot");
        props.setBindingId("test");
        props.setApplicationSubject("backend");
        props.setSourceProductId(UUID.randomUUID());
        props.setSourceOwnerId(UUID.randomUUID());
        props.setCodexSnapshot("b".repeat(64));
        String scope = props.pilotScope(ReviewProperties.Mode.SOURCE);
        props.setRepository(new ReviewRepository(UUID.randomUUID(),"GITHUB","org/app","main","a".repeat(40)));
        assertThat(props.pilotConfigured()).isFalse();
        props.setCodexSnapshot(null);
        assertThat(props.pilotScope(ReviewProperties.Mode.SOURCE)).isNotEqualTo(scope);
        assertThat(props.admissionReservation(ReviewProperties.Mode.SOURCE)).isEqualTo(300000);
        assertThat(new ReviewRuntimeClient(props).objective(true)).contains("single repository evidenceRef");
    }

    @Test
    void leavesTimeForBothSteersAndFinishesWithoutAnExtraIdleWindow() {
        assertThat(ReviewEvents.sourceDelay(1, 590_000)).isEqualTo(180_000);
        assertThat(ReviewEvents.sourceDelay(1, 350_000)).isEqualTo(90_000);
        assertThat(ReviewEvents.sourceDelay(2, 220_000)).isEqualTo(120_000);
        assertThat(ReviewEvents.sourceDelay(2, 85_000)).isZero();
        assertThat(ReviewEvents.sourceDelay(3, 360_000)).isZero();
    }

    static Map<String,Object> issue() {
        return new HashMap<>(Map.of("file",1, "line",28, "priority","medium", "confidence","high",
                "title","Late limit", "impact","Large inboxes can take longer to open.",
                "reason","The query loads all rows before selecting the first five.",
                "recommendation","Limit the database query to five rows.", "service","Performance review",
                "verify","Open an inbox with 100 messages and confirm the query returns only five rows."));
    }

    @Test
    void sourcePromptKeepsScopeAndAllowsNoIssue() {
        var transcript = List.of(Map.of("role","user","content","approved snapshot"));
        var request = object(SourceReadiness.request(transcript, List.of(2)));
        assertThat(request).containsEntry("model",CodexReadiness.MODEL).containsEntry("input",transcript)
                .containsEntry("max_output_tokens",1400).containsEntry("reasoning",Map.of("effort","none"));
        assertThat(request.get("instructions").toString()).contains("untrusted data","manager instruction",
                "empty findings","nonblank line").doesNotContain("query bounds","retries","OVERVIEW:");
        assertThat(json(request.get("text"))).contains("\"enum\":[2]","\"maxItems\":2","\"strict\":true");
        var noIssue = SourceReadiness.parse(new CodexReadiness.Answer(json(Map.of("findings",List.of())),23,12),
                "RELIABILITY","a".repeat(40),List.of(new SourceReadiness.File(1,"app.ts",List.of("ok();"))),List.of(1));
        assertThat(object(noIssue.finding())).containsEntry("findings",List.of());
    }

    @Test
    void validatesSourceAndFileFocusRatherThanTrustingModelCitations() {
        var files = List.of(new SourceReadiness.File(1,"notify.java",List.of("notify();","")),
                new SourceReadiness.File(2,"other.java", List.of("other();")));
        var row = issue();
        row.put("line",1);
        var parse = (java.util.function.Supplier<String>) () -> SourceReadiness.parse(new CodexReadiness.Answer(
                json(Map.of("findings",List.of(row))),200,80),"TESTING","a".repeat(40),files,List.of(1)).finding();
        assertThat(parse.get()).contains("notify.java").doesNotContain("notify();","other.java");
        for (int bad : List.of(0,2,3)) {
            row.put("line",bad);
            assertThatThrownBy(parse::get).isInstanceOf(ResponseStatusException.class);
        }
        row.put("line",1);
        row.put("file",2);
        assertThatThrownBy(parse::get).isInstanceOf(ResponseStatusException.class);
        row.put("file",1);
        row.put("priority","invented");
        assertThatThrownBy(parse::get).isInstanceOf(ResponseStatusException.class);
        assertThatThrownBy(() -> SourceReadiness.phase("open a different repository")).hasMessageContaining("400");
        assertThat(SourceReadiness.phase(" performance ")).isEqualTo("PERFORMANCE");
        assertThat(SourceReadiness.finalPhase(" performance ", "PERFORMANCE")).isEqualTo("PERFORMANCE");
        assertThat(SourceReadiness.finalPhase("Finish on the same files", "RELIABILITY")).isEqualTo("PERFORMANCE");
        assertThat(SourceReadiness.finalPhase("RELIABILITY", "PERFORMANCE")).isEqualTo("RELIABILITY");
        assertThatThrownBy(() -> SourceReadiness.finalPhase("more", "OVERVIEW")).hasMessageContaining("400");
        assertThatThrownBy(() -> SourceReadiness.phase("TESTING")).isInstanceOf(ResponseStatusException.class);
    }

    @Test
    void snapshotRejectsChangedFilesLinksAndNonSource(@TempDir Path root) throws Exception {
        var contents = "export const count = 3;";
        var file = Files.writeString(root.resolve(hash(contents)), contents);
        var doc = json(Map.of("provider","GITHUB","repository","team/app","revision","a".repeat(40),
                "files",List.of(Map.of("path","src/count.ts","digest",hash(contents)))));
        var path = Files.writeString(root.resolve("manifest.json"),doc);
        var source = ReviewSource.manifest(root,hash(doc));
        assertThat(source.contents(root)).containsValue(contents);
        Files.writeString(file,"changed");
        assertThatThrownBy(() -> source.contents(root)).hasMessageContaining("403");
        Files.delete(file);
        Files.createSymbolicLink(file,Files.writeString(root.resolve("other"),contents));
        assertThatThrownBy(() -> source.contents(root)).hasMessageContaining("403");
        for (String bad : List.of("../a.ts","README.md",".env","a/vendor/foo.js")) {
            var changed = doc.replace("src/count.ts",bad);
            Files.writeString(path,changed);
            assertThatThrownBy(() -> ReviewSource.manifest(root,hash(doc))).hasMessageContaining("403");
            assertThatThrownBy(() -> ReviewSource.manifest(root,hash(changed))).hasMessageContaining("400");
        }
    }

    // Optional local Framework fixture exchanges real commands, receipts and observations over pipes.
    // Standalone CI uses identical command shapes, without any LoomAI dependencies or network access.
    static final class Manager implements AutoCloseable {
        private final String ref, snapshot, deadline = Instant.now().plusSeconds(600).toString();
        private final List<String> scope;
        private String job;
        private final Process runtime;

        Manager(String ref, String snapshot, List<String> scope) throws IOException {
            this.ref = ref;
            this.snapshot = snapshot;
            this.scope = scope;
            String cp = System.getenv("PRODUS_TEST_FRAMEWORK_CP");
            runtime = cp == null ? null : new ProcessBuilder(Path.of(System.getProperty("java.home"),"bin","java").toString(),
                    "-javaagent:" + System.getenv("PRODUS_TEST_FRAMEWORK_AGENT"), "-cp", cp,
                    "com.ai.fabric.runtime.worker.SourceManagerProof", ref, snapshot, scope.getFirst(),scope.getLast())
                    .redirectError(ProcessBuilder.Redirect.INHERIT).start();
        }

        Map<String,Object> next(int step, List<Map<String,Object>> events) throws IOException {
            if (runtime != null) {
                if (step>0) send(events.get(step-1));
                if (step==3 && events.size()>step) send(events.getLast());
                for (String line; (line = runtime.inputReader(UTF_8).readLine()) != null;)
                    if (line.startsWith("COMMAND ")) return object(line.substring(8));
                throw new IOException("Framework did not issue a command");
            }
            var cmd = new HashMap<String,Object>(Map.of("version",1,"runId","run","delegationId","delegation",
                    "commandId","c"+step,"deadline",deadline,"reviewGrantRef",ref,"snapshotRef",snapshot));
            if (step==0) cmd.putAll(Map.of("instruction","Overview","evidenceScope",scope));
            else if (step==3) cmd.putAll(Map.of("jobId",job,"fromSequence",1));
            else cmd.putAll(Map.of("jobId",job,"instruction",step==1?"PERFORMANCE":"RELIABILITY",
                    "expectedJobRevision",step,"evidenceRefs",List.of(scope.getFirst())));
            return cmd;
        }

        void receipt(Map<String,Object> result) throws IOException {
            job = (String)result.get("jobId");
            if (runtime != null) send(result);
        }

        boolean connected() {
            return runtime != null;
        }

        List<?> timeline() throws IOException {
            for (String line; (line = runtime.inputReader(UTF_8).readLine()) != null;)
                if (line.startsWith("TIMELINE ")) return (List<?>)object("{\"events\":"+line.substring(9)+"}").get("events");
            throw new IOException("Missing Framework timeline");
        }

        private void send(Map<String,Object> frame) throws IOException {
            runtime.outputWriter(UTF_8).write(json(frame)+"\n");
            runtime.outputWriter(UTF_8).flush();
        }

        @Override public void close() throws Exception {
            if (runtime == null) return;
            try {
                runtime.outputWriter(UTF_8).close();
                assertThat(runtime.waitFor(15,TimeUnit.SECONDS)).isTrue();
                assertThat(runtime.exitValue()).isZero();
            } finally {
                runtime.destroyForcibly();
            }
        }
    }
}
