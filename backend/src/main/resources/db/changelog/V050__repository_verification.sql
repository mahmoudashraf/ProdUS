--liquibase formatted sql
--changeset produs:5000
-- Only a new, single-area source grant can carry a task. Null preserves existing snapshots.
ALTER TABLE review_grants ADD COLUMN verification_context TEXT
    CHECK (verification_context IS NULL OR (review_mode='SOURCE' AND review_areas IS NOT NULL
        AND review_areas IN ('PERFORMANCE','RELIABILITY','MAINTAINABILITY','DEVOPS','ARCHITECTURE')));

--changeset produs:5001
-- Allow an operator to provision a full review plus a two-turn recheck.
-- No existing allowance, individual start, usage, or shared spending lock changes.
ALTER TABLE review_allowances DROP CONSTRAINT review_allowances_monthly_worker_micros_check;
ALTER TABLE review_allowances ADD CONSTRAINT review_allowances_monthly_worker_micros_check
    CHECK (monthly_worker_micros BETWEEN 1 AND 2700000);
