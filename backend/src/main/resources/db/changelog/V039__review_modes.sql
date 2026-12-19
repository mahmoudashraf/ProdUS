--liquibase formatted sql
--changeset produs:3900
-- No existing grant is upgraded to source or owner evidence access.
ALTER TABLE review_grants ADD COLUMN review_mode VARCHAR(16) NOT NULL DEFAULT 'LEGACY'
    CHECK (review_mode IN ('LEGACY','EVIDENCE','SOURCE'));
ALTER TABLE review_grants ALTER COLUMN scan_id DROP NOT NULL;
ALTER TABLE review_grants ADD CONSTRAINT review_scan_required CHECK (scan_id IS NOT NULL OR review_mode='SOURCE');
ALTER TABLE review_pilot_budget ADD COLUMN source_scope_hash VARCHAR(64);
ALTER TABLE review_pilot_budget ADD COLUMN source_last_seen BIGINT NOT NULL DEFAULT 0;
CREATE INDEX review_mode_queue ON review_grants(binding_id,review_mode,next_step);
