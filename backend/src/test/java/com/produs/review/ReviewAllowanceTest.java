package com.produs.review;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.core.io.ClassPathResource;
import org.springframework.dao.DataAccessException;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.jdbc.datasource.init.ResourceDatabasePopulator;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.server.ResponseStatusException;

import java.sql.Connection;
import java.time.Clock;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.CyclicBarrier;
import java.util.concurrent.Executors;

import static java.time.ZoneOffset.UTC;
import static java.util.concurrent.TimeUnit.SECONDS;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class ReviewAllowanceTest {
    private static final LocalDate FEB = LocalDate.of(2028, 2, 1);
    private static final int COST = 50_000;
    private final UUID owner = UUID.randomUUID();
    private final String url = "jdbc:h2:mem:" + UUID.randomUUID();
    private JdbcTemplate db;
    private TransactionTemplate tx;
    private Connection keepAlive;

    @BeforeEach
    void setup() throws Exception {
        var source = new DriverManagerDataSource(url + ";MODE=PostgreSQL", "operator", "");
        keepAlive = source.getConnection();
        db = new JdbcTemplate(source);
        tx = new TransactionTemplate(new DataSourceTransactionManager(source));
        db.execute("create table users(id uuid primary key)");
        db.execute("create table product_profiles(id uuid primary key)");
        db.execute("create table scan_runs(id uuid primary key)");
        db.update("insert into users values (?)", owner);
        var schema = new ResourceDatabasePopulator();
        for (String name : new String[]{"V035__loomai_review", "V036__owner_review_requests",
                "V037__review_pilot_budget", "V038__review_cli_turns", "V039__review_modes",
                "V040__review_evidence_reservation", "V043__review_allowance"}) {
            schema.addScript(new ClassPathResource("db/changelog/" + name + ".sql"));
        }
        schema.execute(source);
        // Standalone V043 fixture; ReviewIntegrationTest runs the full V072 constraints.
        db.execute("alter table review_allowance_starts add column tracking_session varchar(64) unique");
    }

    @AfterEach
    void close() throws Exception {
        keepAlive.close();
    }

    private void provision(LocalDate month, int monthly, int daily, int micros, int dailyMicros) {
        provision(month, month.atStartOfDay(), month.plusMonths(1).atStartOfDay(), monthly, daily, micros, dailyMicros);
    }

    private void provision(LocalDate month, LocalDateTime from, LocalDateTime until,
                           int monthly, int daily, int micros, int dailyMicros) {
        db.update("""
                insert into review_allowances(owner_id,month_start,valid_from_utc,expires_at_utc,
                    monthly_starts,daily_starts,monthly_worker_micros,daily_worker_micros,approval_ref)
                values (?,?,?,?,?,?,?,?,'ticket-123')
                """, owner, month, from, until, monthly, daily, micros, dailyMicros);
    }

    private void admit(UUID request, LocalDateTime at, int cost) {
        tx.executeWithoutResult(status -> ReviewAllowance.admit(db, owner, request.toString(), cost,
                Clock.fixed(at.toInstant(UTC), UTC)));
    }

    private void reject(LocalDateTime at, int cost, String reason) {
        assertThatThrownBy(() -> admit(UUID.randomUUID(), at, cost))
                .isInstanceOf(ResponseStatusException.class).hasMessageContaining(reason);
    }

    private void grant(UUID request, LocalDateTime at) {
        UUID product = UUID.randomUUID();
        db.update("insert into product_profiles values (?)", product);
        db.update("""
                insert into review_grants(grant_ref,binding_id,application_subject,owner_id,product_id,
                    evidence_ids,snapshot_ref,expires_at,review_mode,owner_request_id)
                values (?,'binding','app',?,?,'[]','snapshot',?,'SOURCE',?)
                """, request.toString(), owner, product, at.plusHours(1).toInstant(UTC).toEpochMilli(), request);
    }

    @Test
    void noteIsAdvisoryAndNeitherPathCreatesAnAllowance() {
        var request = UUID.randomUUID().toString();
        assertThat(ReviewAllowance.note(db, owner, COST)).contains("Contact support");
        assertThatThrownBy(() -> tx.executeWithoutResult(s -> ReviewAllowance.admit(db, owner, request, COST)))
                .isInstanceOf(ResponseStatusException.class).hasMessageContaining("No review allowance");
        provision(LocalDate.now(UTC).withDayOfMonth(1), 1, 1, COST, COST);
        assertThat(ReviewAllowance.note(db, owner, COST)).isNull();
        assertThat(ReviewAllowance.note(db, UUID.randomUUID(), COST)).contains("No review allowance");
        assertThat(ReviewAllowance.note(db, owner, COST + 1)).contains("monthly allowance");
        assertThatThrownBy(() -> ReviewAllowance.admit(db, owner, request, COST))
                .isInstanceOf(ResponseStatusException.class).hasMessageContaining("transaction");
        tx.executeWithoutResult(s -> {
            ReviewAllowance.admit(db, owner, request, COST);
            s.setRollbackOnly();
        });
        assertThat(ReviewAllowance.note(db, owner, COST)).isNull();
        tx.executeWithoutResult(s -> ReviewAllowance.admit(db, owner, request, COST));
        assertThat(ReviewAllowance.note(db, owner, COST)).contains("review starts for this month");
        assertThat(db.queryForObject("select count(*) from review_allowance_starts", Integer.class)).isOne();
    }

    @Test
    void applicationCanAdmitButCannotProvision() {
        db.execute("create user review_app password ''");
        db.execute("grant select, update on users to review_app");
        db.execute("grant select on review_grants, review_allowances, review_pilot_calls, review_events to review_app");
        db.execute("grant select, insert on review_allowance_starts to review_app");
        provision(FEB, 1, 1, COST, COST);
        var source = new DriverManagerDataSource(url, "review_app", "");
        db = new JdbcTemplate(source);
        tx = new TransactionTemplate(new DataSourceTransactionManager(source));
        assertThatThrownBy(() -> provision(FEB.plusMonths(1), 1, 1, COST, COST))
                .isInstanceOf(DataAccessException.class).hasMessageContaining("Not enough rights");
        admit(UUID.randomUUID(), FEB.atStartOfDay(), COST);
        assertThat(db.queryForObject("select count(*) from review_allowance_starts", Integer.class)).isOne();
    }

    @Test
    void operatorWindowIsFiniteAndCannotBeDuplicated() {
        var start = FEB.atTime(12, 0);
        provision(FEB, start, start.plusDays(1), 2, 1, COST * 2, COST);
        assertThat(db.queryForObject("select provisioned_by from review_allowances", String.class))
                .isEqualToIgnoringCase("operator");
        assertThatThrownBy(() -> provision(FEB, 2, 1, COST * 2, COST))
                .isInstanceOf(DataIntegrityViolationException.class);
        assertThatThrownBy(() -> provision(FEB.plusMonths(1), 2, 1, 1_000_001, COST))
                .isInstanceOf(DataIntegrityViolationException.class);
        assertThatThrownBy(() -> provision(FEB.plusMonths(1), start.plusMonths(1), start.plusMonths(2), 1, 1, COST, COST))
                .isInstanceOf(DataIntegrityViolationException.class);
        reject(start.minusSeconds(1), COST, "not started");
        reject(start, 0, "cost");
        admit(UUID.randomUUID(), start, COST);
        reject(start.plusDays(1), COST, "expired");
    }

    @Test
    void trackedApprovalStillRequiresAnActiveWindowAndAnIdleOwner() {
        var start = FEB.atTime(12, 0);
        var pin = new ReviewTracking("a".repeat(64), "b".repeat(64),
                start.plusHours(3).toInstant(UTC).toEpochMilli(), false);
        java.util.function.Consumer<LocalDateTime> tracked = at -> tx.executeWithoutResult(s ->
                ReviewAllowance.admit(db, owner, UUID.randomUUID().toString(), 0,
                        Clock.fixed(at.toInstant(UTC), UTC), pin));
        assertThatThrownBy(() -> tracked.accept(start)).hasMessageContaining("No review allowance");
        provision(FEB, start, start.plusHours(2), 1, 1, COST, COST);
        assertThatThrownBy(() -> tracked.accept(start.minusSeconds(1))).hasMessageContaining("not started");
        assertThatThrownBy(() -> tracked.accept(start.plusHours(2))).hasMessageContaining("expired");
        admit(UUID.randomUUID(), start, COST);
        assertThatThrownBy(() -> tracked.accept(start.plusMinutes(1))).hasMessageContaining("in progress");
        assertThat(db.queryForObject("select count(*) from review_allowance_starts", Integer.class)).isOne();
    }

    @Test
    void utcDayResetsButManagerStartsPersistUntilAnExplicitNewMonth() {
        var at = FEB.withDayOfMonth(28).atTime(18, 0);
        provision(FEB, 2, 1, COST * 4, COST * 2);
        admit(UUID.randomUUID(), at, COST);
        reject(at.plusHours(5), COST, "starts for today");
        admit(UUID.randomUUID(), at.plusHours(6), COST);
        reject(at.plusDays(1), COST, "starts for this month");
        var march = FEB.plusMonths(1);
        reject(march.atStartOfDay(), COST, "No review allowance");
        provision(march, 1, 1, COST, COST);
        admit(UUID.randomUUID(), march.atStartOfDay(), COST);
        assertThat(db.queryForObject("select count(*) from review_allowance_starts", Integer.class)).isEqualTo(3);
    }

    @Test
    void workerMicrosAreCumulativeWithoutRefundOrGlobalBudgetWrites() {
        db.update("""
                insert into review_pilot_budget(singleton,pilot_id,binding_id,ceiling_micros,reserved_micros)
                values(1,'pilot','binding',500000,150000)
                """);
        var at = FEB.atStartOfDay();
        provision(FEB, 8, 4, 350_000, 300_000);
        UUID request = UUID.randomUUID();
        admit(request, at, 300_000);
        grant(request, at);
        db.update("delete from review_grants where owner_request_id=?", request);
        reject(at.plusHours(2), COST, "daily allowance");
        assertThatThrownBy(() -> admit(request, at.plusDays(1), COST))
                .isInstanceOf(ResponseStatusException.class).hasMessageContaining("already been used");
        admit(UUID.randomUUID(), at.plusDays(1), COST);
        reject(at.plusDays(2), 1, "monthly allowance");
        assertThat(db.queryForObject("select sum(worker_micros) from review_allowance_starts", Long.class))
                .isEqualTo(350_000);
        assertThat(db.queryForObject("select reserved_micros from review_pilot_budget", Integer.class))
                .isEqualTo(150_000);
    }

    @Test
    void pendingAndRunningGrantsSpanMonthsAndReleaseAtDeadlineOrFinalOutcome() {
        var at = FEB.plusMonths(1).atStartOfDay().minusMinutes(10);
        provision(FEB, 1, 1, COST, COST);
        provision(FEB.plusMonths(1), 4, 4, COST * 4, COST * 4);
        UUID first = UUID.randomUUID();
        admit(first, at, COST);
        grant(first, at);
        reject(at.plusMinutes(11), COST, "in progress");
        db.update("update review_grants set job_state='running',deadline=? where owner_request_id=?",
                at.plusMinutes(30).toInstant(UTC).toEpochMilli(), first);
        reject(at.plusMinutes(29), COST, "in progress");
        UUID second = UUID.randomUUID();
        admit(second, at.plusMinutes(30), COST);
        grant(second, at.plusMinutes(30));
        db.update("update review_grants set outcome='completed' where owner_request_id=?", second);
        admit(UUID.randomUUID(), at.plusMinutes(31), COST);
        reject(at.plusMinutes(90), COST, "in progress");
        admit(UUID.randomUUID(), at.plusMinutes(91), COST);
    }

    @Test
    void revocationAndGrantExpiryReleaseTheSlotWithoutRefundingStarts() {
        var at = FEB.atTime(9, 0);
        provision(FEB, 3, 3, COST * 3, COST * 3);
        UUID first = UUID.randomUUID();
        admit(first, at, COST);
        grant(first, at);
        db.update("update review_grants set revoked=true where owner_request_id=?", first);
        UUID second = UUID.randomUUID();
        admit(second, at.plusMinutes(1), COST);
        grant(second, at.plusMinutes(1));
        reject(at.plusHours(1), COST, "in progress");
        admit(UUID.randomUUID(), at.plusMinutes(61), COST);
        reject(at.plusHours(3), COST, "starts for this month");
    }

    @Test
    void concurrentApprovalsForDifferentProductsGetOnlyOneSlot() throws Exception {
        provision(FEB, 5, 5, COST * 5, COST * 5);
        var at = FEB.atStartOfDay();
        var ready = new CyclicBarrier(2);
        Callable<HttpStatus> approval = () -> {
            var request = UUID.randomUUID();
            ready.await(5, SECONDS);
            try {
                tx.executeWithoutResult(s -> {
                    admit(request, at, COST);
                    grant(request, at);
                });
                return HttpStatus.ACCEPTED;
            } catch (ResponseStatusException ex) {
                return HttpStatus.valueOf(ex.getStatusCode().value());
            }
        };
        try (var pool = Executors.newFixedThreadPool(2)) {
            var a = pool.submit(approval);
            var b = pool.submit(approval);
            assertThat(new HttpStatus[]{a.get(10, SECONDS), b.get(10, SECONDS)})
                    .containsExactlyInAnyOrder(HttpStatus.ACCEPTED, HttpStatus.CONFLICT);
        }
        assertThat(db.queryForObject("select count(*) from review_allowance_starts", Integer.class)).isOne();
        assertThat(db.queryForObject("select count(*) from review_grants", Integer.class)).isOne();
    }
}
