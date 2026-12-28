package com.produs.review;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.web.server.ResponseStatusException;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.*;

import static com.produs.review.ReviewJson.*;
import static org.assertj.core.api.Assertions.*;

class NativeFindingsTest {
    @TempDir Path workspace;
    private final ReviewRepository target = new ReviewRepository(
            UUID.randomUUID(), "GITHUB", "owner/app", "main", "a".repeat(40));

    private static Map<String,Object> issue(String path, Object line) {
        var row = ReviewSourceTest.issue();
        row.remove("file");
        row.put("path", path);
        row.put("line", line);
        return row;
    }

    private String validate(String answer) throws IOException {
        return NativeFindings.validate(workspace, target, "PERFORMANCE", answer);
    }

    private static String answer(Object... rows) {
        return json(Map.of("findings", List.of(rows)));
    }

    private void reject(String answer) {
        assertThatThrownBy(() -> validate(answer)).isInstanceOf(ResponseStatusException.class);
    }

    @Test
    void discoveryKeepsAllCitationsAndUsesOnlyRemainingCapacity() throws IOException {
        Files.writeString(workspace.resolve("list.ts"),"read();\n".repeat(14));
        var state=new AdaptiveSteering.State(List.of("OVERVIEW","PERFORMANCE"),1,0,false);
        var turn=new AdaptiveTurn("pin",state,List.of(),true,false,12);
        var task=new CodexReadiness.Task(UUID.randomUUID(),null,"PERFORMANCE",List.of(),List.of(),List.of(),
                "Inspect",ReviewPlan.LEGACY,null,null,turn,true);
        var issues=java.util.stream.IntStream.rangeClosed(1,12).mapToObj(i->issue("list.ts",i)).toList();
        String raw=NativeFindings.validateTurn(workspace,target,task,json(Map.of("findings",issues)),false);
        var data=object(raw);
        assertThat(turn.results("job",2,data)).hasSize(12);
        var projected=object(AdaptiveTurn.projection(data,raw));
        assertThat((List<?>)projected.get("findings")).hasSize(12);
        assertThat(projected).containsEntry("observationDigest","sha256:"+hash(raw));
        var over=new ArrayList<>(issues);
        over.add(issue("list.ts",13));
        assertThatThrownBy(()->NativeFindings.validateTurn(workspace,target,task,json(Map.of("findings",over)),false))
                .isInstanceOf(ResponseStatusException.class);
        var first=validate(answer(issues.getFirst()));
        var follow=new AdaptiveTurn("pin",state,List.of(),true,true,11);
        var next=new CodexReadiness.Task(task.job(),UUID.randomUUID(),task.phase(),
                List.of(new CodexReadiness.Turn(task.phase(),first)),List.of(),List.of(),
                "Explore",ReviewPlan.LEGACY,null,null,follow,true);
        var valid=json(Map.of("revisions",List.of(),"findings",issues.subList(1,4)));
        var discovered=object(NativeFindings.validateTurn(workspace,target,next,valid,false));
        assertThat(follow.results("job",3,discovered)).hasSize(3);
        for (var invalid:List.of(issues.getFirst(),issue("list.ts",15),issue("../list.ts",4))) {
            String bad=json(Map.of("revisions",List.of(),"findings",List.of(invalid)));
            assertThatThrownBy(()->NativeFindings.validateTurn(workspace,target,next,bad,false))
                    .isInstanceOf(ResponseStatusException.class);
        }
    }

    @Test
    void validationOffKeepsTheBatchWithoutSendingSensitiveProseOrReadingOutsideTheCheckout() throws IOException {
        String copied = "return orders.get(\"latest\");";
        Files.writeString(workspace.resolve("list.ts"), copied+"\n\n");
        var task = new CodexReadiness.Task(UUID.randomUUID(),null,"PERFORMANCE",List.of(),List.of(),List.of(),
                "Inspect",ReviewPlan.LEGACY,null,null,null,false);
        var first = issue("list.ts",1);
        first.put("reason","Bearer sample");
        first.put("impact","Quote: "+copied);
        var other = issue("list.ts",2);
        other.put("reason","No punctuation");
        var input = answer(first,other,other,issue("list.ts",100));
        var output = NativeFindings.validateTurn(workspace,target,task,input,false);
        assertThat(output).doesNotContain("Bearer", "orders.get");
        var rows = (List<?>) object(output).get("findings");
        assertThat(rows).hasSize(4);
        assertThat(object(json(rows.getFirst()))).containsEntry("reason","[redacted]")
                .containsEntry("impact","[redacted]").containsEntry("title",first.get("title"));
        assertThat(object(json(rows.getLast()))).containsEntry("line",100);
        assertThat(json(RepositorySession.prompt(task,target).schema())).doesNotContain("\"pattern\"");
        assertThat(json(NativeFindings.schema())).contains("\"pattern\"");
        for (String bad : List.of(answer(issue("../list.ts",1)),answer(issue("list.ts",0)), "not JSON")) {
            assertThatThrownBy(() -> NativeFindings.validateTurn(workspace,target,task,bad,false))
                    .isInstanceOf(ResponseStatusException.class);
        }
    }

    @Test
    void relaxedRecheckProtectsReasonButStillRequiresTheRequestedReference() throws IOException {
        Files.writeString(workspace.resolve("list.ts"),"load();\n");
        var state = new AdaptiveSteering.State(List.of("OVERVIEW","PERFORMANCE","PERFORMANCE"),1,1,false);
        var turn = new AdaptiveTurn("pin",state,List.of(Map.of("ref","item","revision",1)),true,true,11);
        var task = new CodexReadiness.Task(UUID.randomUUID(),UUID.randomUUID(),"PERFORMANCE",List.of(),
                List.of(),List.of(),"Recheck",ReviewPlan.LEGACY,null,null,turn,false);
        var detail = Map.of("ref","item","revision",1,"relation","supports","reason","x".repeat(48),
                "path","list.ts","line",5);
        String input = json(Map.of("revisions",List.of(detail),"findings",List.of()));
        var output = NativeFindings.validateTurn(workspace,target,task,input,false);
        assertThat(output).contains("[redacted]").doesNotContain("x".repeat(48));
        assertThat(turn.results("job",3,object(output)).getFirst()).containsEntry("revision",2)
                .containsEntry("summary","supports: [redacted]");
        assertThatThrownBy(() -> NativeFindings.validateTurn(workspace,target,task,input.replace("item","unknown"),false))
                .isInstanceOf(ResponseStatusException.class);
    }

    @Test
    void turnSchemaIsClosedAndUsesPathsWithoutFileNumbersOrExcerpts() {
        var schema = NativeFindings.schema();
        assertThat(schema).containsOnlyKeys("type", "properties", "required", "additionalProperties")
                .containsEntry("type", "object").containsEntry("additionalProperties", false)
                .containsEntry("required", List.of("findings"));
        var array = new ObjectMapper().valueToTree(schema).at("/properties/findings");
        assertThat(array.path("type").asText()).isEqualTo("array");
        assertThat(array.path("maxItems").asInt()).isEqualTo(12);
        var item = array.path("items");
        assertThat(item.path("additionalProperties").asBoolean(true)).isFalse();
        var fields = issue("orders.ts", 1).keySet();
        assertThat(object(item.path("properties").toString()).keySet()).isEqualTo(fields);
        assertThat(refs(item.path("required").toString())).containsExactlyInAnyOrderElementsOf(fields);
        assertThat(item.at("/properties/path/type").asText()).isEqualTo("string");
        assertThat(item.at("/properties/line/type").asText()).isEqualTo("integer");
        assertThat(item.at("/properties/line/minimum").asInt()).isOne();
    }

    @Test
    void safeguardsRecordEvidenceWithoutRatingsOrClaimsOfEffectiveness() throws IOException {
        Files.writeString(workspace.resolve("policy.md"), "A documented policy example.\n");
        Files.writeString(workspace.resolve("orders.ts"), "checkOrder();\n");
        var documented = Map.of("path", "policy.md", "line", 1, "evidenceKind", "DOCUMENTED",
                "title", "Order policy", "reason", "Describes the intended check.");
        var observed = Map.of("path", "orders.ts", "line", 1, "evidenceKind", "OBSERVED_CHECK",
                "title", "Order check", "reason", "The order handler calls a check.");
        var inventory = object(NativeFindings.validate(workspace, target, "CONTROLS", answer(documented, observed)));
        assertThat(inventory).containsEntry("effectiveness", "unverified")
                .containsEntry("paths", List.of("policy.md", "orders.ts"));
        assertThat(json(inventory)).contains("Documented claim", "Check observed in source")
                .doesNotContain("priority", "recommendation", "verify", "A documented policy example.");
        assertThat(json(NativeFindings.inventorySchema())).contains("CI_ATTESTATION", "TEST_DEFINITION", "TEST_RESULT")
                .doesNotContain("priority", "confidence", "recommendation");
        assertThat(object(NativeFindings.validate(workspace, target, "CONTROLS", answer())))
                .containsEntry("findings", List.of()).containsEntry("effectiveness", "unverified");
        assertThatThrownBy(() -> NativeFindings.validate(workspace, target, "CONTROLS", answer(issue("orders.ts", 1))))
                .isInstanceOf(ResponseStatusException.class);
        var definition = new HashMap<>(observed);
        definition.put("evidenceKind", "CI_DEFINITION");
        assertThat(NativeFindings.validate(workspace, target, "CONTROLS", answer(definition)))
                .contains("Verification step defined", "unverified").doesNotContain("Configured CI step");
        var copied = new HashMap<>(documented);
        copied.put("reason", "A documented policy example.");
        assertThatThrownBy(() -> NativeFindings.validate(workspace, target, "CONTROLS", answer(copied)))
                .isInstanceOf(ResponseStatusException.class);
    }

    @Test
    void emptyReviewHasNoImpliedCoverage() throws IOException {
        var result = NativeFindings.validate(workspace, target, "OVERVIEW", answer());
        assertThat(object(result)).isEqualTo(Map.of("topic", "OVERVIEW", "revision", target.revision(),
                "paths", List.of(), "focus", List.of(), "findings", List.of()));
    }

    private String verification(String answer) throws IOException {
        return NativeFindings.validate(workspace, target, "PERFORMANCE", answer, true);
    }

    private static Map<String,Object> verdict(String outcome, String path, Object line, String reason) {
        return Map.of("outcome", outcome, "path", path, "line", line, "reason", reason);
    }

    @Test
    void verificationRequiresEmptyOrientationThenOneExplicitVerdictOnTheNewSource() throws IOException {
        Files.writeString(workspace.resolve("moved.ts"), "load();\r\n  \r\nreturn page();\r\n");
        String overview = NativeFindings.validate(workspace, target, "OVERVIEW", answer(), true);
        assertThat(overview).isEqualTo(NativeFindings.validate(workspace, target, "OVERVIEW", answer()));
        assertThatThrownBy(() -> NativeFindings.validate(workspace, target, "OVERVIEW",
                answer(issue("moved.ts", 3)), true)).isInstanceOf(ResponseStatusException.class);
        assertThatThrownBy(() -> verification(answer())).isInstanceOf(ResponseStatusException.class);

        for (String outcome : List.of("supported", "still-open", "inconclusive")) {
            var row = verdict(outcome, "moved.ts", 3, "The paging call delegates the read to a separate service.");
            var raw = json(Map.of("verification", row));
            assertThat(object(verification(raw))).isEqualTo(Map.of("topic", "PERFORMANCE",
                    "revision", target.revision(), "findings", List.of(), "paths", List.of("moved.ts"),
                    "focus", List.of(1), "verification", row));
            reject(raw);
            for (String phase : List.of("OVERVIEW", "CONTROLS"))
                assertThatThrownBy(() -> NativeFindings.validate(workspace, target, phase, raw, true))
                        .isInstanceOf(ResponseStatusException.class);
        }
    }

    @Test
    void verdictCannotSupplyProvenanceOrSubstituteFindingsOrProseForADecision() throws IOException {
        Files.writeString(workspace.resolve("a.ts"), "load();");
        var row = verdict("still-open", "a.ts", 1, "The limit is applied only after fetching all rows.");
        for (String answer : List.of(answer(issue("a.ts", 1)), json(Map.of("verification", row, "revision", "forged")),
                json(Map.of("verification", row, "findings", List.of(issue("a.ts", 1)))),
                json(Map.of("verification", Map.of("path", "a.ts", "line", 1, "reason", "The fix is supported.")))))
            assertThatThrownBy(() -> verification(answer)).isInstanceOf(ResponseStatusException.class);
        for (var field : Map.<String,Object>of("outcome", "fixed", "reviewer", "owner", "file", 1,
                "reason", "   ok           ", "line", "1").entrySet()) {
            var bad = new HashMap<>(row);
            bad.put(field.getKey(), field.getValue());
            assertThatThrownBy(() -> verification(json(Map.of("verification", bad))))
                    .isExactlyInstanceOf(ResponseStatusException.class);
        }
    }

    @Test
    void onlyBlankOrOutOfRangeTargetLinesQualifyForCorrection() throws IOException {
        String source = "return orders.get(\"latest\");";
        Path file = Files.writeString(workspace.resolve("a.ts"), source + "\n \nconst token = 'private';\n");
        Files.createSymbolicLink(workspace.resolve("alias.ts"), file);
        String reason = "The caller does not establish how many orders are loaded.";
        for (int line : List.of(2, 4, Integer.MAX_VALUE)) {
            var row = verdict("inconclusive", "a.ts", line, reason);
            assertThatThrownBy(() -> verification(json(Map.of("verification", row))))
                    .isInstanceOf(SourceReadiness.UnusableCitation.class);
        }
        for (var row : List.of(verdict("supported", "a.ts", 0, reason), verdict("supported", "a.ts", 1.5, reason),
                verdict("supported", "a.ts", 3, reason), verdict("supported", "alias.ts", 1, reason),
                verdict("supported", "../a.ts", 1, reason), verdict("supported", "missing.ts", 1, reason),
                verdict("supported", "a.ts", 1, "Evidence: " + source), verdict("supported", "a.ts", 1, reason + "\n"),
                verdict("supported", "a.ts", 1, "Bearer sample"), verdict("supported", "a.ts", 1, reason.repeat(5)))) {
            assertThatThrownBy(() -> verification(json(Map.of("verification", row))))
                    .isExactlyInstanceOf(ResponseStatusException.class).hasMessageNotContaining(source);
        }
    }

    @Test
    void assignsIndicesInCitationOrderAndReusesThemForTheSamePath() throws IOException {
        Files.createDirectory(workspace.resolve("src"));
        Files.writeString(workspace.resolve("src/z.ts"), "load();\r\n  \r\nreturn allOrders.slice(0, 5);");
        Files.writeString(workspace.resolve("a.ts"), "display();");
        var first = issue("src/z.ts", 3);
        var second = issue("a.ts", 1);
        var result = object(validate(answer(first, second)));
        first.put("file", 1);
        second.put("file", 2);
        assertThat(result).isEqualTo(Map.of("topic", "PERFORMANCE", "revision", target.revision(),
                "paths", List.of("src/z.ts", "a.ts"), "focus", List.of(1, 2), "findings", List.of(first, second)));

        var same = object(validate(answer(issue("src/z.ts", 1), issue("src/z.ts", 3))));
        assertThat(same).containsEntry("paths", List.of("src/z.ts")).containsEntry("focus", List.of(1));
        assertThat((List<?>) same.get("findings")).extracting(row -> ((Map<?,?>) row).get("file"))
                .isEqualTo(List.of(1, 1));
    }

    @Test
    void rejectsMissingBlankSensitiveOrNonIntegerLineWithoutMovingTheCitation() throws IOException {
        Files.writeString(workspace.resolve("a.ts"), "load();\n \t\nconst token = 'private';\nreturn rows;\n");
        for (Object line : List.of(0, -1, 2, 3, 5, Integer.MAX_VALUE, "1", 1.5)) {
            reject(answer(issue("a.ts", 1), issue("a.ts", line)));
        }
    }

    @Test
    void rejectsTraversalMetadataAndLinksEvenWhenTheyResolveToRealLines() throws IOException {
        Path file = Files.writeString(Files.createDirectory(workspace.resolve("src")).resolve("a.ts"), "load();");
        Files.createSymbolicLink(workspace.resolve("alias.ts"), file);
        Files.createSymbolicLink(workspace.resolve("alias"), file.getParent());
        for (String name : List.of(".git", ".CoDeX", ".agents")) {
            Files.writeString(Files.createDirectory(workspace.resolve("src/" + name)).resolve("a.ts"), "load();");
            reject(answer(issue("src/" + name + "/a.ts", 1)));
        }
        for (String path : List.of(file.toString(), "src", "missing.ts", "../src/a.ts", "src/../src/a.ts",
                "./src/a.ts", "src//a.ts", "src\\a.ts", "C:/src/a.ts", "alias.ts", "alias/a.ts")) {
            reject(answer(issue(path, 1)));
        }
    }

    @Test
    void rejectsForgedFieldsDuplicateRowsAndInvalidReviewValues() throws IOException {
        Files.writeString(workspace.resolve("a.ts"), "load();");
        var row = issue("a.ts", 1);
        reject(answer(row, row));
        reject(answer(row, row, row));
        reject(json(Map.of("findings", List.of(row), "revision", target.revision())));
        reject("{\"findings\":[],\"findings\":[]}");
        reject(answer() + "{}");
        for (String key : List.of("file", "citation", "excerpt", "priority", "confidence", "service")) {
            var bad = issue("a.ts", 1);
            bad.put(key, key.equals("file") ? 1 : "");
            reject(answer(bad));
        }
    }

    @Test
    void decodedProseCannotContainSecretsOrQuoteAnotherCitedFile() throws IOException {
        String source = "return orders.get(\"latest\");";
        Files.writeString(workspace.resolve("a.ts"), "load();\n    " + source);
        Files.writeString(workspace.resolve("b.ts"), "display();");
        for (String value : List.of("Check " + source + " here.", "Bearer sample", "x".repeat(48))) {
            var row = issue("b.ts", 1);
            row.put("reason", value);
            String encoded = answer(row, issue("a.ts", 1)).replace("return", "\\u0072eturn").replace("Bearer", "\\u0042earer");
            assertThatThrownBy(() -> validate(encoded)).isInstanceOf(ResponseStatusException.class)
                    .hasMessageNotContaining(value).hasMessageNotContaining(source);
        }
    }

    @Test
    void signedLimitIncludesPathsAndJsonEscaping() throws IOException {
        String path = "folder/".repeat(25) + "orders.ts";
        Files.createDirectories(workspace.resolve(path).getParent());
        Files.writeString(workspace.resolve(path), "load();\nreturn rows;");
        var first = issue(path, 1);
        var second = issue(path, 2);
        for (var row : List.of(first, second)) {
            for (String field : List.of("impact", "reason", "recommendation")) {
                row.put(field, "\"".repeat(198) + "a.");
            }
            row.put("verify", "\"".repeat(158) + "a.");
        }
        reject(answer(first, second));
        first.put("verify", "Check the returned count.");
        assertThat(validate(answer(first, second)).length()).isLessThanOrEqualTo(3936);
    }
}
