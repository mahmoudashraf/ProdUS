--liquibase formatted sql
--changeset produs:3600
-- Existing pilot grants do not authorize an owner-initiated Runtime start.
ALTER TABLE review_grants ADD COLUMN owner_request_id UUID;
ALTER TABLE review_grants ADD COLUMN owner_target VARCHAR(64);
CREATE UNIQUE INDEX review_owner_request ON review_grants(owner_id,owner_request_id);
CREATE INDEX review_product_history ON review_grants(product_id,owner_id,expires_at);
