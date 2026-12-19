package com.produs.review;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.*;

import static com.produs.review.ReviewJson.*;
import static java.nio.charset.StandardCharsets.UTF_8;
import static org.assertj.core.api.Assertions.assertThat;

record RepositoryFixture(Path path, String revision, String name) {
    static RepositoryFixture create(Path root, String name) throws Exception {
        var path = Files.createDirectory(root.resolve(name));
        git(path,"init","-b","main","--template=");
        Files.writeString(path.resolve("README.md"), "Documentation is not application code.");
        Files.writeString(path.resolve(".env"), "never-send-env");
        Files.createSymbolicLink(path.resolve("other.ts"), Path.of(".env"));
        Files.writeString(path.resolve("credentials.ts"), "never-send-credentials");
        Files.writeString(Files.createDirectory(path.resolve("vendor")).resolve("example.ts"),"never-send-dependencies");
        Files.writeString(path.resolve("a.ts"), "export const unused = 'never-send-unread';");
        Files.writeString(path.resolve("b.ts"), "export const token = 'never-send-key';\n"
                + "export function " + name + "(){ return data.readAll().slice(0, 5); }\n"
                + "\n".repeat(64) + "function unrequested(){ return 'never-send-window'; }");
        Files.writeString(path.resolve("c.ts"), "export const show = () => " + name + "();");
        git(path,"add",".");
        git(path,"commit","-m","Create " + name);
        return new RepositoryFixture(path,git(path,"rev-parse","HEAD"),name);
    }

    private static String git(Path cwd, String... args) throws Exception {
        var command = new ArrayList<>(List.of("/usr/bin/git","-c","user.name=Test","-c","user.email=test@example.invalid",
                "-c","core.hooksPath=/dev/null"));
        command.addAll(List.of(args));
        var builder = new ProcessBuilder(command).directory(cwd.toFile());
        builder.environment().clear();
        builder.environment().putAll(Map.of("PATH","/usr/bin:/bin","HOME","/nonexistent","GIT_CONFIG_NOSYSTEM","1"));
        var process = builder.start();
        String out = new String(process.getInputStream().readAllBytes(),UTF_8);
        assertThat(process.waitFor()).isZero();
        return out.strip();
    }

    ReviewRepository target(UUID source) {
        return new ReviewRepository(source,"GITHUB","team/" + name,"main",revision);
    }

    Optional<byte[]> respond(byte[] request, int number) {
        String body = new String(request,UTF_8);
        assertThat(body).contains(revision).doesNotContain("never-send", "credentials.ts", "README.md",
                "other.ts", "vendor/", path.toString(), name.equals("orders") ? "invoices" : "orders");
        if (number > 3) assertThat(body).contains("Late limit");
        String answer;
        if (number % 3 == 1) {
            assertThat(body).contains("repository_reads","3 c.ts").doesNotContain("export const show","data.readAll");
            answer = json(Map.of("reads", List.of(Map.of("id",3,"start",1))));
        } else if (number % 3 == 2) {
            assertThat(body).contains("repository_reads","export const show",name+"()").doesNotContain("data.readAll");
            answer = json(Map.of("reads", List.of(Map.of("id",2,"start",1))));
        } else {
            assertThat(body).contains("source_readiness","data.readAll","export const show");
            var issue = ReviewSourceTest.issue();
            issue.put("file",2);
            issue.put("line",2);
            if (number == 6) issue.put("title","Unbounded rows");
            answer = json(Map.of("findings",number == 9 ? List.of() : List.of(issue)));
        }
        var message = Map.of("role","assistant","type","message","status","completed",
                "content",List.of(Map.of("type","output_text","text",answer)));
        return Optional.of(json(Map.of("status","completed","model",CodexReadiness.MODEL,"output",List.of(message),
                "usage",Map.of("input_tokens",1100,"output_tokens",80))).getBytes(UTF_8));
    }
}
