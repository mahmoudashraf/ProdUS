--liquibase formatted sql
--changeset produs:3500
CREATE TABLE review_workers (
    binding_id VARCHAR(128) NOT NULL,
    application_subject VARCHAR(255) NOT NULL,
    last_seen BIGINT NOT NULL,
    PRIMARY KEY(binding_id,application_subject)
);

-- One grant admits one delegation. Its row lock serializes commands, worker steps and output revisions.
CREATE TABLE review_grants (
    grant_ref VARCHAR(64) PRIMARY KEY,
    binding_id VARCHAR(128) NOT NULL,
    application_subject VARCHAR(255) NOT NULL,
    owner_id UUID NOT NULL REFERENCES users(id),
    product_id UUID NOT NULL REFERENCES product_profiles(id),
    scan_id UUID NOT NULL REFERENCES scan_runs(id),
    evidence_ids TEXT NOT NULL,
    snapshot_ref VARCHAR(80) NOT NULL,
    expires_at BIGINT NOT NULL,
    revoked BOOLEAN NOT NULL DEFAULT FALSE,
    run_id VARCHAR(128),
    delegation_id VARCHAR(128),
    job_id VARCHAR(64) UNIQUE,
    deadline BIGINT,
    job_state VARCHAR(24) NOT NULL DEFAULT 'pending',
    revision INT NOT NULL DEFAULT 0,
    scope_refs TEXT,
    next_step BIGINT,
    watermark INT NOT NULL DEFAULT 0,
    outcome VARCHAR(24),
    UNIQUE(binding_id,run_id),
    UNIQUE(binding_id,delegation_id)
);
CREATE INDEX review_next_step ON review_grants(binding_id,next_step);
CREATE INDEX review_expiry ON review_grants(expires_at);

CREATE TABLE review_commands (
    grant_ref VARCHAR(64) NOT NULL REFERENCES review_grants(grant_ref) ON DELETE CASCADE,
    command_id VARCHAR(128) NOT NULL,
    request_hash VARCHAR(64) NOT NULL,
    receipt TEXT NOT NULL,
    pending_refs TEXT,
    revision INT NOT NULL,
    PRIMARY KEY(grant_ref,command_id)
);

CREATE TABLE review_events (
    grant_ref VARCHAR(64) NOT NULL REFERENCES review_grants(grant_ref) ON DELETE CASCADE,
    event_id VARCHAR(64) PRIMARY KEY,
    seq INT NOT NULL,
    payload TEXT NOT NULL,
    due_at BIGINT,
    attempts INT NOT NULL DEFAULT 0,
    delivery VARCHAR(24) NOT NULL DEFAULT 'pending',
    receipt_id VARCHAR(128),
    UNIQUE(grant_ref,seq)
);
CREATE INDEX review_event_delivery ON review_events(due_at);

CREATE TABLE review_outputs (
    grant_ref VARCHAR(64) NOT NULL REFERENCES review_grants(grant_ref) ON DELETE CASCADE,
    cursor_id VARCHAR(512) NOT NULL,
    ordinal INT NOT NULL,
    proposal_id VARCHAR(128),
    revision INT,
    status VARCHAR(32),
    payload TEXT NOT NULL,
    PRIMARY KEY(grant_ref,cursor_id),
    UNIQUE(grant_ref,ordinal),
    UNIQUE(grant_ref,proposal_id,revision)
);

CREATE TABLE review_nonces (
    nonce_hash VARCHAR(64) PRIMARY KEY,
    expires_at BIGINT NOT NULL
);
CREATE INDEX review_nonce_expiry ON review_nonces(expires_at);
