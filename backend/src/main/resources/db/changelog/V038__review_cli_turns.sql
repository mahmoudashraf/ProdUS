--liquibase formatted sql
--changeset produs:3800
ALTER TABLE review_grants ADD COLUMN cli_thread UUID UNIQUE;
ALTER TABLE review_commands ADD COLUMN cli_phase VARCHAR(16);
ALTER TABLE review_pilot_calls ADD COLUMN cli_phase VARCHAR(16);
ALTER TABLE review_pilot_calls ADD COLUMN finding TEXT;
