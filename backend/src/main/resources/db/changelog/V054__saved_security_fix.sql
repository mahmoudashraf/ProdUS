--liquibase formatted sql
--changeset produs:5400
-- An owner-approved handoff, not a retained worker transcript or verification result.
ALTER TABLE scanner_risk_threads ADD COLUMN fix_id UUID;
ALTER TABLE scanner_risk_threads ADD COLUMN fix_finding_id UUID;
ALTER TABLE scanner_risk_threads ADD COLUMN fix_review_ref VARCHAR(128);
ALTER TABLE scanner_risk_threads ADD COLUMN fix_category VARCHAR(64);
ALTER TABLE scanner_risk_threads ADD COLUMN fix_saved_at TIMESTAMP;
ALTER TABLE scanner_risk_threads ADD COLUMN fix_suggestion VARCHAR(360);
ALTER TABLE scanner_risk_threads ADD COLUMN fix_verification VARCHAR(240);
ALTER TABLE scanner_risk_threads ADD COLUMN fix_limitation VARCHAR(240);
