--liquibase formatted sql
--changeset produs:6000
-- A product record, not an execution grant. Chat uses a separate public ID.
CREATE TABLE product_review_runs (
    review_id UUID PRIMARY KEY,
    grant_ref VARCHAR(64) NOT NULL UNIQUE,
    owner_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    product_id UUID NOT NULL REFERENCES product_profiles(id) ON DELETE CASCADE,
    source_id UUID NOT NULL REFERENCES scan_sources(id) ON DELETE CASCADE,
    repository VARCHAR(250) NOT NULL,
    private_id BIGINT,
    revision VARCHAR(40) NOT NULL,
    authority_scope VARCHAR(64) NOT NULL,
    snapshot_digest VARCHAR(64) NOT NULL,
    selection_digest VARCHAR(64) NOT NULL,
    skills TEXT NOT NULL,
    origin VARCHAR(10) NOT NULL CHECK (origin IN ('review','chat')),
    result VARCHAR(12) NOT NULL CHECK (result IN ('pending','complete','incomplete')),
    started_ms BIGINT NOT NULL,
    expires_ms BIGINT NOT NULL
);
CREATE INDEX product_review_by_owner ON product_review_runs(owner_id,product_id,started_ms);

-- The source worker needs INSERT only here. Receiver verifies against the
-- corresponding command, raw observation and event before retaining any text.
CREATE TABLE review_finding_handoff (
    grant_ref VARCHAR(64) NOT NULL,
    step INTEGER NOT NULL,
    job_id VARCHAR(64) NOT NULL,
    command_id VARCHAR(128) NOT NULL,
    event_id VARCHAR(64) NOT NULL UNIQUE,
    observation_digest VARCHAR(64) NOT NULL,
    created_ms BIGINT NOT NULL,
    PRIMARY KEY(grant_ref,step)
);
CREATE TABLE product_review_observations (
    review_id UUID NOT NULL REFERENCES product_review_runs(review_id) ON DELETE CASCADE,
    step INTEGER NOT NULL,
    event_id VARCHAR(64) NOT NULL UNIQUE,
    method_pin VARCHAR(180) NOT NULL,
    observation_digest VARCHAR(64) NOT NULL,
    observed_ms BIGINT NOT NULL,
    findings TEXT NOT NULL,
    PRIMARY KEY(review_id,step)
);
