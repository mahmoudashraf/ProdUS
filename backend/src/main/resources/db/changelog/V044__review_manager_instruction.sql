--liquibase formatted sql
--changeset produs:4400
-- Transient, accepted manager input only. Never part of the public receipt.
ALTER TABLE review_commands ADD COLUMN manager_instruction VARCHAR(2048);
