--liquibase formatted sql
--changeset produs:3700
-- One isolated pilot DB, one operator-provisioned budget. Never reset on grant cleanup.
CREATE TABLE review_pilot_budget (
    singleton INT PRIMARY KEY CHECK (singleton = 1),
    pilot_id VARCHAR(128) NOT NULL,
    binding_id VARCHAR(128) NOT NULL,
    scope_hash VARCHAR(64),
    last_seen BIGINT NOT NULL DEFAULT 0,
    ceiling_micros INT NOT NULL CHECK (ceiling_micros BETWEEN 1 AND 1000000),
    reserved_micros INT NOT NULL DEFAULT 0 CHECK (reserved_micros BETWEEN 0 AND ceiling_micros)
);

CREATE TABLE review_pilot_calls (
    job_id VARCHAR(64) NOT NULL,
    step INT NOT NULL,
    reserved_at BIGINT NOT NULL,
    reserved_micros INT NOT NULL,
    state VARCHAR(24) NOT NULL,
    input_tokens INT,
    output_tokens INT,
    PRIMARY KEY (job_id,step)
);
