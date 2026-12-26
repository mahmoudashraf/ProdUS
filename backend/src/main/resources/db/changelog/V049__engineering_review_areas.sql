--liquibase formatted sql
--changeset produs:4900
-- V045's generated PostgreSQL name (V040 owns review_grants_check).
-- Preserve both NULL and the exact order of every existing selection.
ALTER TABLE review_grants DROP CONSTRAINT review_grants_check1;
ALTER TABLE review_grants ALTER COLUMN review_areas TYPE VARCHAR(96);
ALTER TABLE review_grants ADD CONSTRAINT review_source_areas CHECK (
    review_areas IS NULL OR (
        review_mode = 'SOURCE'
        AND review_areas ~ '^(PERFORMANCE|RELIABILITY|MAINTAINABILITY|DEVOPS|ARCHITECTURE|CONTROLS)(,(PERFORMANCE|RELIABILITY|MAINTAINABILITY|DEVOPS|ARCHITECTURE|CONTROLS)){0,5}$'
        AND review_areas !~ '(^|,)([A-Z]+),([A-Z]+,)*\2(,|$)'
    )
);

-- Seven extended turns at 300,000 micros. Only widen provisioning limits:
-- no top-ups, resets, retroactive reservations or changes to daily limits.
ALTER TABLE review_allowances DROP CONSTRAINT review_allowances_monthly_worker_micros_check;
ALTER TABLE review_allowances ADD CONSTRAINT review_allowances_monthly_worker_micros_check
    CHECK (monthly_worker_micros BETWEEN 1 AND 2100000);
ALTER TABLE review_allowance_starts DROP CONSTRAINT review_allowance_starts_worker_micros_check;
ALTER TABLE review_allowance_starts ADD CONSTRAINT review_allowance_starts_worker_micros_check
    CHECK (worker_micros BETWEEN 1 AND 2100000);
ALTER TABLE review_grants ADD COLUMN source_budget_micros INT
    CHECK (source_budget_micros IS NULL OR (review_mode='SOURCE' AND source_budget_micros BETWEEN 1 AND 2100000));

--changeset produs:4901 dbms:postgresql splitStatements:false
-- An operator-scoped ceiling may share V037's constraint name. Never replace
-- it, even if the current balance would fit under the new factory ceiling.
DO $migration$
BEGIN
    LOCK TABLE review_pilot_budget IN ACCESS EXCLUSIVE MODE;
    IF EXISTS (
        SELECT 1 FROM pg_catalog.pg_constraint
        WHERE conrelid = 'review_pilot_budget'::regclass
          AND conname = 'review_pilot_budget_ceiling_micros_check'
          AND contype = 'c' AND convalidated AND NOT connoinherit
          AND pg_catalog.pg_get_expr(conbin, conrelid) = '((ceiling_micros >= 1) AND (ceiling_micros <= 1000000))'
    ) THEN
        ALTER TABLE review_pilot_budget DROP CONSTRAINT review_pilot_budget_ceiling_micros_check;
        ALTER TABLE review_pilot_budget ADD CONSTRAINT review_pilot_budget_ceiling_micros_check
            CHECK (ceiling_micros BETWEEN 1 AND 2100000);
    END IF;
END
$migration$;
