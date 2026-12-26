package com.produs.review;

import com.produs.ProdusApplication;
import com.produs.entity.User;
import com.produs.product.ProductProfile;
import com.produs.product.ProductProfileRepository;
import com.produs.repository.UserRepository;
import com.produs.scanner.*;
import jakarta.servlet.Filter;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.web.servlet.FilterRegistrationBean;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.core.Ordered;
import org.springframework.core.env.MapPropertySource;
import org.springframework.http.HttpStatus;
import org.springframework.web.context.support.StandardServletEnvironment;
import org.springframework.web.server.ResponseStatusException;

import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.security.SecureRandom;
import java.time.Instant;
import java.util.*;

import static com.produs.review.ReviewJson.json;

/** Standalone, test-classpath only. No changes to the application's component scan or security chain. */
public final class ReviewPilot {
    private static final String LOCAL = "https://127.0.0.1:";
    private record Fixture(User owner, ReviewGrants.Approval approval) {}

    public static void main(String[] args) throws Exception {
        if (args.length != 1 || !Set.of("serve", "exercise").contains(args[0]))
            throw new IllegalArgumentException("Expected serve or exercise");
        boolean exercise = args[0].equals("exercise");
        int port = port("PILOT_PORT");
        int runtime = exercise ? port : port("PILOT_RUNTIME_PORT");
        if (!exercise && runtime == port) throw new IllegalArgumentException("Runtime requires its own TLS port");
        Path file = Path.of(required("PILOT_GRANT_FILE")).toAbsolutePath();
        Path report = file.resolveSibling(file.getFileName() + ".owner.json");
        if (!Files.isDirectory(file.getParent()) || Files.exists(file) || Files.exists(report))
            throw new IllegalArgumentException("Use new grant/report files in a private directory");

        String password = required("PILOT_STORE_PASSWORD");
        System.setProperty("javax.net.ssl.trustStore", Path.of(required("PILOT_TRUSTSTORE")).toRealPath().toString());
        System.setProperty("javax.net.ssl.trustStoreType", "PKCS12");
        System.setProperty("javax.net.ssl.trustStorePassword", password);
        System.setProperty("http.nonProxyHosts", "127.0.0.1");
        var spring = new SpringApplication(ProdusApplication.class);
        spring.setEnvironment(environment(port, runtime, password));
        spring.setAddCommandLineProperties(false);
        String binding = required("PILOT_BINDING_ID");
        String callback = ReviewController.BASE + binding + "/";
        spring.addInitializers(context -> context.getBeanFactory().registerSingleton("pilotIngress", ingress(callback)));

        try (var context = spring.run();
             var client = new ReviewPilotClient(port, context.getBean(ReviewProperties.class))) {
            var config = context.getBean(ReviewProperties.class);
            ReviewSchema.engineeringAreas(context.getBean(org.springframework.jdbc.core.JdbcTemplate.class));
            ReviewSchema.specialist(config);
            if (!config.ready() || !config.getRuntimeOrigin().toString().equals(LOCAL + runtime))
                throw new IllegalStateException("Incomplete or incorrect pilot binding");
            Fixture fixture = seed(context);
            var grants = context.getBean(ReviewGrants.class);
            // Use the private owner's service, not a fabricated HTTP login or a second permission path.
            awaitScheduler(grants);
            var grant = grants.issue(fixture.owner(), fixture.approval());
            String ref = (String) grant.get("reviewGrantRef");
            var auth = Map.<String, Object>of("version", 2, "specialistId", config.getSpecialistId(),
                    "reviewGrantRef", ref, "snapshotRef", grant.get("snapshotRef"),
                    "bindingId", binding, "applicationSubject", config.getApplicationSubject());
            var verified = client.authorize(callback + "authorize", auth, exercise);
            if (!Boolean.TRUE.equals(verified.get("authorized")) || !ref.equals(verified.get("reviewGrantRef"))
                    || !config.getSpecialistId().equals(verified.get("specialistId"))
                    || !grant.get("snapshotRef").equals(verified.get("snapshotRef"))
                    || !grant.get("expiresAt").equals(verified.get("expiresAt"))
                    || !List.copyOf((Collection<?>) grant.get("evidenceScope")).equals(verified.get("evidenceScope")))
                throw new IllegalStateException("Grant not verified");

            var handoff = new TreeMap<>(grant);
            handoff.put("mcpUrl", LOCAL + port + "/mcp");
            handoff.put("deliveryUrl", LOCAL + port + callback + "events");
            handoff.put("authorizeUrl", LOCAL + port + callback + "authorize");
            handoff.put("authorizeBody", auth);
            handoff.put("startBody", Map.of("specialistId", config.getSpecialistId(), "reviewGrantRef", ref, "snapshotRef", grant.get("snapshotRef"),
                    "objective", "Review the approved scanner inventory. Request severity and confidence for the observed evidence while the job is active. Reconcile coverage after completion."));
            write(report, json(read(grants, fixture.owner(), ref)));
            write(file, json(handoff));
            System.out.println("Review pilot ready: " + LOCAL + port + " mode=" + args[0]);
            if (exercise) {
                var receipt = client.exercise(verified);
                var ownerReport = read(grants, fixture.owner(), ref);
                for (int i = 0; i < 20 && !attempted(ownerReport); i++) {
                    Thread.sleep(250);
                    ownerReport = read(grants, fixture.owner(), ref);
                }
                write(report, json(ownerReport));
                System.out.println("MCP receipt: " + json(receipt));
                System.out.println("Owner report: " + json(ownerReport));
                if (!"completed".equals(ownerReport.get("jobState")) || !Integer.valueOf(2).equals(ownerReport.get("jobRevision"))
                        || !Integer.valueOf(3).equals(ownerReport.get("eventWatermark")) || !attempted(ownerReport)
                        || !((List<?>) ownerReport.get("outputs")).stream().map(entry -> ((Map<?, ?>) entry).get("output"))
                        .map(output -> ((Map<?, ?>) output).get("runId")).toList().equals(List.of(receipt.get("runId"))))
                    throw new IllegalStateException("Incomplete local worker review");
                return;
            }
            String prior = null;
            while (context.isActive() && Instant.now().toEpochMilli() < (long) grant.get("expiresAt") - 2000) {
                String current = json(read(grants, fixture.owner(), ref));
                if (!current.equals(prior)) write(report, current);
                prior = current;
                Thread.sleep(1500);
            }
        }
    }

    private static void awaitScheduler(ReviewGrants grants) throws InterruptedException {
        for (int i = 0; i < 40; i++) {
            try {
                grants.requireAdmission(ReviewProperties.Mode.LEGACY, ReviewPlan.LEGACY);
                return;
            } catch (ResponseStatusException unavailable) {
                if (unavailable.getStatusCode() != HttpStatus.SERVICE_UNAVAILABLE) throw unavailable;
                Thread.sleep(250);
            }
        }
        throw new IllegalStateException("No review worker heartbeat");
    }

    private static boolean attempted(Map<String, Object> report) {
        var deliveries = (List<?>) report.get("delivery");
        return deliveries.size() == 3 && deliveries.stream().allMatch(row ->
                (int) ((Map<?, ?>) row).get("attempts") >= 1 && !"sending".equals(((Map<?, ?>) row).get("delivery")));
    }

    private static StandardServletEnvironment environment(int port, int runtime, String password) throws Exception {
        var env = new StandardServletEnvironment();
        // Do not inherit datasource, profile, provider, proxy target or customer configuration from a developer shell.
        var sources = env.getPropertySources();
        sources.remove("systemProperties");
        sources.remove("systemEnvironment");
        env.setActiveProfiles("test");
        Map<String, Object> props = new HashMap<>();
        props.put("spring.config.location", "classpath:/application-test.yml");
        props.put("spring.datasource.url", "jdbc:h2:mem:pilot_" + UUID.randomUUID() + ";DB_CLOSE_ON_EXIT=FALSE");
        props.put("spring.datasource.driver-class-name", "org.h2.Driver");
        props.put("spring.jpa.hibernate.ddl-auto", "create-drop");
        props.put("spring.jpa.defer-datasource-initialization", true);
        props.put("spring.liquibase.enabled", false);
        props.put("spring.sql.init.mode", "always");
        props.put("spring.sql.init.schema-locations", List.of(
                "classpath:db/changelog/V035__loomai_review.sql", "classpath:db/changelog/V036__owner_review_requests.sql",
                "classpath:db/changelog/V037__review_pilot_budget.sql", "classpath:db/changelog/V038__review_cli_turns.sql",
                "classpath:db/changelog/V039__review_modes.sql", "classpath:db/changelog/V040__review_evidence_reservation.sql",
                "classpath:db/changelog/V041__connected_review_repositories.sql", "classpath:db/changelog/V043__review_allowance.sql",
                "classpath:db/changelog/V044__review_manager_instruction.sql", "classpath:db/changelog/V045__review_areas.sql",
                "classpath:db/changelog/V047__review_method.sql", "classpath:db/changelog/V059__private_engage.sql"));
        props.put("server.address", "127.0.0.1");
        props.put("server.port", port);
        props.put("server.ssl.enabled", true);
        props.put("server.ssl.key-store", Path.of(required("PILOT_KEYSTORE")).toRealPath().toUri().toString());
        props.put("server.ssl.key-store-type", "PKCS12");
        props.put("server.ssl.key-store-password", password);
        props.put("app.mock-auth.enabled", false);
        props.put("app.notifications.delivery.enabled", false);
        props.put("app.scanner.scheduler-enabled", true);
        props.put("app.scanner.worker-enabled", true);
        props.put("loomai.enabled", false);
        props.put("supabase.url", LOCAL + port);
        props.put("aws.s3.endpoint", LOCAL + port);
        props.put("logging.level.com.produs", "WARN");
        props.put("logging.level.org.springframework.boot.autoconfigure.security", "ERROR");
        props.put("produs.mcp.require-auth", true);
        props.put("produs.mcp.api-key", HexFormat.of().formatHex(new SecureRandom().generateSeed(32)));
        props.put("produs.review.enabled", true);
        props.put("produs.review.starts-enabled", true);
        props.put("produs.review.worker-enabled", true);
        props.put("produs.review.delivery-enabled", true);
        props.put("produs.review.progress-enabled", true);
        props.put("produs.review.runtime-origin", LOCAL + runtime);
        for (String property : List.of("binding-id", "application-subject", "mcp-key", "runtime-key-id",
                "runtime-secret", "worker-key-id", "worker-secret")) {
            String name = "PILOT_" + property.toUpperCase(Locale.ROOT).replace('-', '_');
            props.put("produs.review." + property, required(name));
        }
        sources.addFirst(new MapPropertySource("isolated-review-pilot", props));
        return env;
    }

    private static FilterRegistrationBean<Filter> ingress(String callback) {
        var paths = Set.of("/mcp", callback + "authorize", callback + "events");
        var bean = new FilterRegistrationBean<Filter>();
        bean.setOrder(Ordered.HIGHEST_PRECEDENCE);
        bean.setFilter((request, response, chain) -> {
            var http = (HttpServletRequest) request;
            if (!"POST".equals(http.getMethod()) || !paths.contains(http.getRequestURI())
                    || http.getHeader("Authorization") != null || http.getQueryString() != null) {
                ((HttpServletResponse) response).setStatus(404);
                return;
            }
            chain.doFilter(request, response);
        });
        return bean;
    }

    private static Fixture seed(ConfigurableApplicationContext context) {
        User owner = context.getBean(UserRepository.class).save(User.builder().role(User.UserRole.PRODUCT_OWNER)
                .email(UUID.randomUUID() + "@pilot.invalid").build());
        var product = new ProductProfile();
        product.setOwner(owner);
        product.setName("Synthetic booking pilot");
        context.getBean(ProductProfileRepository.class).save(product);
        var source = new ScanSource();
        source.setOwner(owner);
        source.setCreatedBy(owner);
        source.setProductProfile(product);
        source.setDisplayName("Synthetic CI");
        context.getBean(ScanSourceRepository.class).save(source);
        var scan = new ScanRun();
        scan.setScanSource(source);
        scan.setRequestedBy(owner);
        scan.setProductProfile(product);
        scan.setStatus(ScanRun.RunStatus.COMPLETED);
        context.getBean(ScanRunRepository.class).save(scan);
        var tool = new ToolRun();
        tool.setScanRun(scan);
        tool.setToolName("Private synthetic inventory");
        tool.setNormalizedCount(1);
        tool.setStatus(ToolRun.ToolStatus.COMPLETED);
        context.getBean(ToolRunRepository.class).save(tool);
        var item = new ScannerEvidenceItem();
        item.setToolRun(tool);
        item.setScanRun(scan);
        item.setProductProfile(product);
        item.setTitle("Private synthetic evidence");
        item.setSource("Private CI");
        item.setSummary("Local-only synthetic booking evidence");
        item.setCreatedBy(owner);
        var items = context.getBean(ScannerEvidenceItemRepository.class);
        items.save(item);
        var finding = new NormalizedFinding();
        finding.setProductProfile(product);
        finding.setScanRun(scan);
        finding.setToolRun(tool);
        finding.setEvidenceItem(item);
        finding.setFingerprint(UUID.randomUUID().toString());
        finding.setTitle("Private synthetic finding");
        finding.setDescription("Local-only synthetic finding");
        finding.setSourceTool("Private CI");
        finding.setSeverity(NormalizedFinding.FindingSeverity.HIGH);
        context.getBean(NormalizedFindingRepository.class).save(finding);
        item.setFinding(finding);
        items.save(item);
        return new Fixture(owner, new ReviewGrants.Approval(product.getId(), scan.getId(), List.of(item.getId()), true));
    }

    private static Map<String, Object> read(ReviewGrants grants, User owner, String ref) {
        var outputs = new ArrayList<Object>();
        Map<String, Object> page;
        while (true) {
            page = grants.read(owner, ref, outputs.size());
            var entries = (List<?>) page.get("outputs");
            outputs.addAll(entries);
            if (entries.size() < 32) break;
        }
        var report = new TreeMap<>(page);
        report.put("outputs", outputs);
        return report;
    }

    private static void write(Path destination, String body) throws Exception {
        Path tmp = Files.createTempFile(destination.getParent(), "ReviewPilot", ".part");
        try {
            Files.writeString(tmp, body);
            Files.move(tmp, destination, StandardCopyOption.ATOMIC_MOVE, StandardCopyOption.REPLACE_EXISTING);
        } finally {
            Files.deleteIfExists(tmp);
        }
    }

    private static int port(String name) {
        int port = Integer.parseInt(required(name));
        if (port < 1024 || port > 65535) throw new IllegalArgumentException(name);
        return port;
    }

    private static String required(String name) {
        String value = System.getenv(name);
        if (value == null || value.isBlank() || value.contains("${")) throw new IllegalArgumentException("Missing or invalid " + name);
        return value;
    }
}
