package com.produs.review;

import com.zaxxer.hikari.HikariDataSource;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.support.TransactionTemplate;

import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.DriverManager;
import java.util.concurrent.TimeUnit;

/** Network-isolated Linux probe, including the real worker's native startup policy. */
public final class ReviewWorkerBootstrapSmoke {
    private static final String URL = "jdbc:h2:mem:worker;MODE=PostgreSQL;DB_CLOSE_DELAY=-1";

    public static void main(String[] args) throws Exception {
        if (!Files.readString(Path.of("/run/secrets/produs_review_openai_key")).strip()
                .equals("offline-qualification-not-a-key")) throw new IllegalStateException("Use a private test mount");
        try (var connection = DriverManager.getConnection(URL, "sa", "");
             var sql = connection.createStatement()) {
            sql.execute("create table review_pilot_budget(singleton int, pilot_id varchar, binding_id varchar, "
                    + "source_scope_hash varchar, source_last_seen bigint, studio_seen_at bigint)");
            sql.execute("insert into review_pilot_budget values (1,'isolated','other',null,null,null)");
            sql.execute("create table review_grants(grant_ref varchar, binding_id varchar, application_subject varchar, "
                    + "next_step bigint, review_mode varchar, snapshot_ref varchar)");
        }
        String[] settings = {
                "--spring.datasource.url=" + URL, "--spring.datasource.username=sa", "--spring.datasource.password=",
                "--spring.datasource.driver-class-name=org.h2.Driver", "--spring.datasource.hikari.maximum-pool-size=2",
                "--spring.datasource.hikari.minimum-idle=0", "--spring.liquibase.enabled=false", "--server.port=-1",
                "--app.scanner.scheduler-enabled=false", "--app.scanner.worker-enabled=false",
                "--produs.review.pilot-id=isolated", "--produs.review.binding-id=approved",
                "--produs.review.specialist-id=repository-review", "--produs.review.release-id=rel-test",
                "--produs.review.binding-revision=1", "--produs.review.tenant-id=tenant",
                "--produs.review.customer-id=customer", "--produs.review.connection-id=connection",
                "--produs.review.deployment-id=deployment",
                "--produs.review.application-subject=stage", "--produs.review.connected-repositories=true",
                "--produs.review.worker-enabled=true", "--produs.review.openai-enabled=true",
                "--produs.review.poll-ms=250", "--spring.main.banner-mode=off", "--logging.level.root=OFF",
                "--produs.review.owner-enabled=false"
        };
        try (var context = ReviewWorkerBootstrap.application().run(settings)) {
            if (context.containsBean("entityManagerFactory") || context.containsBean("liquibase")
                    || !context.getBeansOfType(ReviewOutbox.class).isEmpty()
                    || !context.getBeansOfType(ReviewController.class).isEmpty()
                    || context.getBean(HikariDataSource.class).getMaximumPoolSize() != 2)
                throw new AssertionError("Unexpected services or pool");
            var db = context.getBean(JdbcTemplate.class);
            var worker = context.getBean(PilotReviewWorker.class);
            context.getBean(TransactionTemplate.class);
            worker.poll();
            if (db.queryForObject("select source_last_seen from review_pilot_budget", Long.class) != null)
                throw new AssertionError("Wrong binding accepted");
            db.update("update review_pilot_budget set binding_id='approved'");
            long deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(5);
            String expected = context.getBean(ReviewProperties.class).admissionScope(ReviewProperties.Mode.SOURCE);
            while (!expected.equals(db.queryForObject("select source_scope_hash from review_pilot_budget", String.class))) {
                if (System.nanoTime() >= deadline) throw new AssertionError("No scoped heartbeat");
                Thread.sleep(100);
            }
            System.out.println("PASS: minimal source worker, isolated binding and scheduled heartbeat");
        }
        settings[settings.length - 1] = "--produs.review.owner-enabled=true";
        try (var ignored = ReviewWorkerBootstrap.application().run(settings)) {
            throw new AssertionError("Owner role accepted");
        } catch (RuntimeException rejected) {
            Throwable root = rejected;
            while (root.getCause() != null) root = root.getCause();
            if (!"Evidence pilot requires an isolated, configured private worker".equals(root.getMessage())) throw rejected;
            System.out.println("PASS: mixed owner and worker roles rejected");
        }
    }
}
