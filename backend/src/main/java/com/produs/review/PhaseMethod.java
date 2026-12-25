package com.produs.review;

import java.io.IOException;
import java.nio.file.*;
import java.util.Comparator;
import java.util.List;
import java.util.Map;

import static com.produs.review.ReviewJson.*;
import static java.nio.charset.StandardCharsets.UTF_8;
import static java.nio.file.LinkOption.NOFOLLOW_LINKS;

/** Release pins select methodology. Never load instructions from a checkout. */
record PhaseMethod(String phase, String name, String version, String digest, String snapshot) {
    PhaseMethod(String phase, String name, String version, String digest) {
        this(phase, name, version, digest, null);
    }
    static final List<PhaseMethod> ALL = List.of(
            new PhaseMethod("PERFORMANCE", "performance-review", "0.3.0",
                    "7cb5caa1bc8401a08914fd335bc535f73ac5c3789fbaed4de39e80df42f49df8"),
            new PhaseMethod("RELIABILITY", "reliability-review", "0.3.0",
                    "9fbf3d2d6edb7ba6f4ffa07b77a09484bee5febda6715f13561d76d87cd8cf61"),
            new PhaseMethod("MAINTAINABILITY", "maintainability-review", "0.1.0",
                    "98331e3e62c3846b6159f8a927a17d944aee84d3b2d03f8b1077573e34175d58"),
            new PhaseMethod("DEVOPS", "devops-review", "0.1.0",
                    "c045ae390f5e017768cf14bdfe73441a6fb5320d9a52c3baff14a1e09a1cd37c"),
            new PhaseMethod("ARCHITECTURE", "architecture-review", "0.1.0",
                    "5d837fc53bb73535e7af3a83317ebefeb81cb6325b5d08a08fdc7240c830dd55"),
            new PhaseMethod("CONTROLS", "control-evidence", "0.1.0",
                    "c0a27ec213e6acdaeb39aa81406a7470beb6bc53ac17bb7ff971e808e66fb7b9"),
            new PhaseMethod("SQL_QUERIES", "sql-query-review", "0.1.0",
                    "0f2adeffee194aaabcf198204f7e8725bd24d7577f9efe06b34ec53d7fa0324e"),
            new PhaseMethod("REQUEST_LATENCY", "request-latency-review", "0.1.0",
                    "1fea3d0b3af05e90c3ff435d84f39dc043b486e3ee9cbe9d4e096211c378eb0e"),
            new PhaseMethod("CODE_SIZE", "code-size-review", "0.1.0",
                    "6bfa1112e622519b745d9b8399864ade076109070c1e40473d5a207c54549395"),
            new PhaseMethod("FRONTEND_WEIGHT", "frontend-weight-review", "0.1.0",
                    "ad3736ab87605e11bcd47f2d4cef278b8602e0b21e0391f73585063d35eba248"),
            new PhaseMethod("DELIVERY_PIPELINE", "delivery-pipeline-review", "0.1.0",
                    "c92f77dd5afed8a36000eb7108d3c343284262d0791cec307c0dfb3007b0fd39"),
            new PhaseMethod("LIVE_FUNCTIONS", "live-functions-review", "0.1.0",
                    "d1b7b345176d3291fe2f042e85ff3f26a214c4aee9d81d57767902909ff256f0"),
            new PhaseMethod("FEATURE_GAPS", "feature-gaps-review", "0.1.0",
                    "6bdd10bd366ece51ce50290af91b39a532af4696d41460eea150885699d2dde6"),
            new PhaseMethod("API_CONTRACTS", "api-contracts-review", "0.1.0",
                    "7d576b7c509d8c64fb479efcf6cf7ea3f0166640d18d94ac455c93ea3e127637"),
            new PhaseMethod("CRITICAL_FLOW", "critical-flow-review", "0.1.0",
                    "9decc9d58aef32329d551a4302f00aea6aec87044f4f09b86042d5158faa4527"),
            new PhaseMethod("DATA_INTEGRITY", "data-integrity-review", "0.1.0",
                    "9b93e7333de898fc5f5b158f177df09bcd7d302a63a08bd04e3078b55b6b5943"),
            new PhaseMethod("BUSINESS_RULES", "business-rules-review", "0.1.0",
                    "97d4d934ecb81815f7286629ec883c682c3691919075a9c47022c82c06e4e84c"),
            new PhaseMethod("TEST_GAPS", "test-gaps-review", "0.1.0",
                    "3c2eb5fe0c9cd16ddb5f8cef7dd16b7114e3251336c1241bc7d80ec882045d46"),
            new PhaseMethod("AI_CODE_CLEANUP", "ai-code-cleanup-review", "0.1.0",
                    "0d837d0fb14f2b58a78371796f0253ef9362cc4ecb0d63f6dc7f6d3937dfbde3"),
            new PhaseMethod("ERROR_RECOVERY", "error-recovery-review", "0.1.0",
                    "f6e9d15f56a3b8c644c11f4ae5213568a8c294f2a87824ef361c801fc0b9fa84"),
            new PhaseMethod("OBSERVABILITY", "observability-review", "0.1.0",
                    "d338b6f09e132e7ed56f4f3bf6bcb8268b680e98ace2cb0eb5899ba4ef51762b"),
            new PhaseMethod("ENV_CONFIG", "env-config-review", "0.1.0",
                    "f29761cc99a3f14d55e9173dba84eefb9f491da8211ff6db7acb739666377b51"),
            new PhaseMethod("INTEGRATIONS", "integrations-review", "0.1.0",
                    "9988fc9dcb0f56be2057eeae9a03c83d31424760474f0a33faae64a2d8502965"),
            new PhaseMethod("AI_QUALITY", "ai-quality-review", "0.1.0",
                    "73049e98a0d37720acf6d7b2f080c35bc793479d3571b8d9159d971e7d75c4c7"),
            new PhaseMethod("PAYMENTS", "payments-review", "0.1.0",
                    "bcb540ed5f2503b35838c2f39e917947a18b47fcca0916b0e3fcc8e5bcfe9523"),
            new PhaseMethod("RESOURCE_COST", "resource-cost-review", "0.1.0",
                    "cc273931f656dc286d010383e98493f09d505d5de838f4eef5517bc10b8d9086"));
    private static final List<PhaseMethod> ELEVEN = ALL.stream()
            .filter(method -> ReviewPlan.ELEVEN.contains(method.phase)).toList();
    private static final List<PhaseMethod> ENGINEERING = ALL.stream()
            .filter(method -> ReviewPlan.ENGINEERING.contains(method.phase)).toList();
    private static final List<PhaseMethod> ORIGINAL = ALL.stream()
            .filter(method -> ReviewPlan.ORIGINAL.contains(method.phase)).toList();
    private static final String ORIGINAL_DIGEST = hash(canonical(ORIGINAL));
    private static final String ENGINEERING_DIGEST = hash(canonical(ENGINEERING));
    private static final String ELEVEN_DIGEST = hash(canonical(ELEVEN));
    private static final String FULL_DIGEST = hash(canonical());

    String pin() { return String.join(":", phase, name, version, digest); }
    static String canonical() {
        return canonical(ALL);
    }
    private static String canonical(List<PhaseMethod> methods) {
        return "produs.skills.v1\n" + String.join("\n", methods.stream()
                .sorted(Comparator.comparing(PhaseMethod::phase)).map(PhaseMethod::pin).toList()) + "\n";
    }
    private static List<PhaseMethod> release(String digest) {
        if (ORIGINAL_DIGEST.equals(digest)) return ORIGINAL;
        if (ENGINEERING_DIGEST.equals(digest)) return ENGINEERING;
        if (ELEVEN_DIGEST.equals(digest)) return ELEVEN;
        if (FULL_DIGEST.equals(digest)) return ALL;
        throw denied();
    }
    static List<String> areas(String digest) {
        return digest == null ? ReviewPlan.ORIGINAL : release(digest).stream().map(PhaseMethod::phase).toList();
    }
    static String check(String expected) {
        if (expected == null || expected.isBlank()) return null;
        release(expected).forEach(PhaseMethod::bytes);
        return expected;
    }
    static PhaseMethod select(String expected, String phase) {
        if (expected == null || expected.isBlank()) {
            if (!"OVERVIEW".equals(phase) && !ReviewPlan.ORIGINAL.contains(phase)) throw denied();
            return null;
        }
        var methods = release(expected);
        if ("OVERVIEW".equals(phase)) return null;
        return methods.stream().filter(m -> m.phase.equals(phase)).findFirst().orElseThrow(ReviewJson::denied);
    }
    byte[] bytes() {
        if (snapshot != null) {
            var data = snapshot.getBytes(UTF_8);
            if (!StudioSkill.topic(phase) || data.length > 8192 || !hash(data).equals(digest)) throw denied();
            return data;
        }
        try (var stream = PhaseMethod.class.getResourceAsStream("/review/methods/" + name + "/SKILL.md")) {
            if (stream == null) throw denied();
            byte[] data = stream.readNBytes(8193);
            if (data.length > 8192 || !hash(data).equals(digest)) throw denied();
            return data;
        } catch (IOException e) { throw denied(); }
    }
    Map<String,String> input(Path home) throws IOException {
        Path dir = home;
        for (String part : List.of(".agents", "skills", name)) {
            dir = dir.resolve(part);
            if (!Files.exists(dir, NOFOLLOW_LINKS)) Files.createDirectory(dir);
            if (!Files.isDirectory(dir, NOFOLLOW_LINKS)) throw denied();
        }
        var path = dir.resolve("SKILL.md");
        if (!Files.exists(path, NOFOLLOW_LINKS)) Files.write(path, bytes(), StandardOpenOption.CREATE_NEW);
        if (!Files.isRegularFile(path, NOFOLLOW_LINKS) || Files.size(path) > 8192
                || !hash(Files.readAllBytes(path)).equals(digest)) throw denied();
        return Map.of("type","skill","name",name,"path",path.toString());
    }
    String instructions() { return new String(bytes(), UTF_8); }
}
