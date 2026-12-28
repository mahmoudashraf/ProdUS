package com.produs.review;

import liquibase.Contexts;
import liquibase.Liquibase;
import liquibase.database.jvm.JdbcConnection;
import liquibase.resource.ClassLoaderResourceAccessor;
import org.springframework.jdbc.core.JdbcTemplate;

final class ReviewSchema {
    private ReviewSchema() {}

    static void specialist(ReviewProperties config) {
        config.setSpecialistId("repository-review");
        config.setReleaseId("rel-test");
        config.setBindingRevision(1);
        config.setTenantId("tenant");
        config.setCustomerId("customer");
        config.setDeploymentId("deployment");
        config.setConnectionId("connection");
    }

    static void engineeringAreas(JdbcTemplate db) {
        // H2 generates opaque names for the inline CHECKs in V037, V043 and V045.
        // Match PostgreSQL's names, then run the same unmodified production migration.
        rename(db, "review_grants", "review_grants_check1", "%REVIEW_AREAS%");
        rename(db, "review_pilot_budget", "review_pilot_budget_ceiling_micros_check", "%1000000%");
        rename(db, "review_allowances", "review_allowances_monthly_worker_micros_check", "%1000000%");
        rename(db, "review_allowance_starts", "review_allowance_starts_worker_micros_check", "%1000000%");
        try (var migration = new Liquibase("db/changelog/V049__engineering_review_areas.sql",
                new ClassLoaderResourceAccessor(), new JdbcConnection(db.getDataSource().getConnection()))) {
            migration.update(new Contexts());
        } catch (Exception e) {
            throw new IllegalStateException(e);
        }
        try (var migration = new Liquibase("db/changelog/V050__repository_verification.sql",
                new ClassLoaderResourceAccessor(), new JdbcConnection(db.getDataSource().getConnection()))) {
            migration.update(new Contexts());
        } catch (Exception e) {
            throw new IllegalStateException(e);
        }
        rename(db, "review_grants", "review_verification_area", "%VERIFICATION_CONTEXT%");
        for (String file : java.util.List.of("V055__product_improvement_reviews.sql", "V056__product_review_skills.sql",
                "V057__skill_library.sql", "V057__skill_studio.sql", "V058__review_specialist.sql",
                "V060__product_review_findings.sql", "V064__review_decisions.sql", "V065__review_discovery.sql",
                "V072__review_tracking.sql", "V073__review_tracking_window.sql")) {
            if (file.startsWith("V072")) {
                rename(db,"review_grants","review_grants_check1","%SOURCE_BUDGET_MICROS%");
                rename(db,"product_review_admissions","product_review_admissions_reserved_micros_check","%RESERVED_MICROS%");
            }
            if (file.startsWith("V065")) rename(db,"product_review_revisions",
                    "product_review_revisions_item_index_check","%ITEM_INDEX%");
            try (var migration = new Liquibase("db/changelog/" + file,
                    new ClassLoaderResourceAccessor(), new JdbcConnection(db.getDataSource().getConnection()))) {
                migration.update(new Contexts());
            } catch (Exception e) {
                throw new IllegalStateException(e);
            }
        }
        // The PostgreSQL-only catalog guard is exercised by ReviewBudgetMigration.sql.
        db.execute("alter table review_pilot_budget drop constraint review_pilot_budget_ceiling_micros_check");
        db.execute("alter table review_pilot_budget add constraint review_pilot_budget_ceiling_micros_check "
                + "check (ceiling_micros between 1 and 2100000)");
    }

    private static void rename(JdbcTemplate db, String table, String name, String clause) {
        String old = db.queryForObject("""
                select t.constraint_name from information_schema.table_constraints t
                join information_schema.check_constraints c using (constraint_catalog, constraint_schema, constraint_name)
                where lower(t.table_name)=? and c.check_clause like ?
                """, String.class, table, clause);
        db.execute("alter table " + table + " rename constraint " + old + " to " + name);
    }
}
