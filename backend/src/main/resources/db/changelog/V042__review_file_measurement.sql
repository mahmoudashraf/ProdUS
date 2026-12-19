--liquibase formatted sql
--changeset produs:4200
-- Only a numeric public tree measurement, never code, paths, or untrusted free text.
ALTER TABLE scanner_evidence_items ADD COLUMN reviewed_file_bytes BIGINT
    CHECK (reviewed_file_bytes IS NULL OR reviewed_file_bytes > 65536);
