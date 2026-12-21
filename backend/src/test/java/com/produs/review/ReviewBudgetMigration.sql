-- psql -X -f ReviewBudgetMigration.sql against a disposable local PostgreSQL database.
\set ON_ERROR_STOP on
BEGIN;
CREATE SCHEMA review_budget_migration_test;
SET LOCAL search_path TO review_budget_migration_test;
CREATE TABLE users(id UUID PRIMARY KEY);
CREATE TABLE product_profiles(id UUID PRIMARY KEY);
CREATE TABLE scan_runs(id UUID PRIMARY KEY);
\ir ../../../../../main/resources/db/changelog/V035__loomai_review.sql
\ir ../../../../../main/resources/db/changelog/V037__review_pilot_budget.sql
\ir ../../../../../main/resources/db/changelog/V039__review_modes.sql
\ir ../../../../../main/resources/db/changelog/V040__review_evidence_reservation.sql
\ir ../../../../../main/resources/db/changelog/V043__review_allowance.sql
\ir ../../../../../main/resources/db/changelog/V045__review_areas.sql
INSERT INTO review_pilot_budget(singleton, pilot_id, binding_id, ceiling_micros, reserved_micros)
VALUES (1, 'fixture', 'scope-a', 1000000, 320000);
SAVEPOINT factory;

\ir ../../../../../main/resources/db/changelog/V049__engineering_review_areas.sql
DO $test$
BEGIN
    IF NOT EXISTS (SELECT FROM review_pilot_budget WHERE ceiling_micros=1000000 AND reserved_micros=320000)
    THEN RAISE EXCEPTION 'Migration changed the original ledger'; END IF;
    UPDATE review_pilot_budget SET ceiling_micros=2100000;
    BEGIN
        UPDATE review_pilot_budget SET ceiling_micros=2100001;
        RAISE EXCEPTION 'Factory ceiling is unbounded';
    EXCEPTION WHEN check_violation THEN NULL;
    END;
END
$test$;

ROLLBACK TO SAVEPOINT factory;
ALTER TABLE review_pilot_budget DROP CONSTRAINT review_pilot_budget_ceiling_micros_check;
ALTER TABLE review_pilot_budget ADD CONSTRAINT review_pilot_budget_ceiling_micros_check
    CHECK (ceiling_micros BETWEEN 1 AND 1000000 OR
           (ceiling_micros=3400000 AND singleton=1 AND binding_id='scope-a' AND pilot_id='fixture'));
UPDATE review_pilot_budget SET ceiling_micros=3400000, reserved_micros=2300000;
CREATE TEMP TABLE original_check AS
    SELECT oid AS original_oid, pg_get_constraintdef(oid) AS definition FROM pg_constraint
    WHERE conrelid='review_pilot_budget'::regclass AND conname='review_pilot_budget_ceiling_micros_check';
\ir ../../../../../main/resources/db/changelog/V049__engineering_review_areas.sql
DO $test$
BEGIN
    IF NOT EXISTS (SELECT FROM original_check JOIN pg_constraint ON original_oid=oid
                   WHERE definition=pg_get_constraintdef(oid))
    THEN RAISE EXCEPTION 'Scoped constraint was replaced'; END IF;
    IF NOT EXISTS (SELECT FROM review_pilot_budget WHERE ceiling_micros=3400000 AND reserved_micros=2300000)
    THEN RAISE EXCEPTION 'Migration changed the scoped ledger'; END IF;
    BEGIN
        UPDATE review_pilot_budget SET binding_id='scope-b';
        RAISE EXCEPTION 'Scoped exception transferred to another binding';
    EXCEPTION WHEN check_violation THEN NULL;
    END;
END
$test$;
ROLLBACK;
