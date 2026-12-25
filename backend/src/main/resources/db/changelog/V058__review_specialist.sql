--liquibase formatted sql
--changeset produs:5800
-- Retain prior reports without assigning their grants to a new recipient.
ALTER TABLE review_grants ADD COLUMN specialist_id VARCHAR(48);
ALTER TABLE review_grants ADD COLUMN specialist_release_id VARCHAR(128);
ALTER TABLE review_grants ADD COLUMN binding_revision BIGINT;
ALTER TABLE review_workers ADD COLUMN authority_hash VARCHAR(64);
