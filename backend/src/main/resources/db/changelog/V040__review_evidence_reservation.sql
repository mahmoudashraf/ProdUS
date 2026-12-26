--liquibase formatted sql
--changeset produs:4000
-- Only new owner evidence jobs can claim prepaid calls. Do not infer a reservation from prior spend.
ALTER TABLE review_grants ADD COLUMN evidence_reserved_micros INT NOT NULL DEFAULT 0
    CHECK (evidence_reserved_micros >= 0 AND (review_mode='EVIDENCE' OR evidence_reserved_micros=0));
