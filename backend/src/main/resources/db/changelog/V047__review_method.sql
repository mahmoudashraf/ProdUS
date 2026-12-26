--liquibase formatted sql
--changeset produs:4700
ALTER TABLE review_grants ADD COLUMN method_digest VARCHAR(64);
ALTER TABLE review_pilot_calls ADD COLUMN delivered_method VARCHAR(180);
ALTER TABLE review_grants ADD COLUMN archived_methods TEXT;
