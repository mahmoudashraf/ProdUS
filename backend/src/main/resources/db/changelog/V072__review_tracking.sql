--liquibase formatted sql
--changeset produs:7200
-- Provisioned by the operator after authenticated chat creation. Application and
-- worker roles get SELECT only. A durable start consumes the pin even on failure.
CREATE TABLE review_tracking_sessions (
    session_digest VARCHAR(64) PRIMARY KEY CHECK (session_digest ~ '^[0-9a-f]{64}$'),
    scope_digest VARCHAR(64) NOT NULL CHECK (scope_digest ~ '^[0-9a-f]{64}$'),
    expires_at BIGINT NOT NULL CHECK (expires_at > 0),
    revoked BOOLEAN NOT NULL DEFAULT FALSE,
    approval_ref VARCHAR(128) NOT NULL CHECK (CHAR_LENGTH(TRIM(approval_ref)) > 0),
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
);
ALTER TABLE review_allowance_starts ADD COLUMN tracking_session VARCHAR(64) UNIQUE
    REFERENCES review_tracking_sessions(session_digest);
ALTER TABLE review_allowance_starts DROP CONSTRAINT review_allowance_starts_worker_micros_check;
ALTER TABLE review_allowance_starts ADD CONSTRAINT review_allowance_starts_worker_micros_check
    CHECK ((tracking_session IS NULL AND worker_micros BETWEEN 1 AND 2100000)
        OR (tracking_session IS NOT NULL AND worker_micros=0));

ALTER TABLE review_grants ADD COLUMN tracking_session VARCHAR(64) UNIQUE
    REFERENCES review_allowance_starts(tracking_session);
ALTER TABLE review_grants DROP CONSTRAINT review_grants_check1;
ALTER TABLE review_grants ADD CONSTRAINT review_source_reservation CHECK (
    (tracking_session IS NULL AND (source_budget_micros IS NULL OR
        (review_mode='SOURCE' AND source_budget_micros BETWEEN 1 AND 2100000)))
    OR (tracking_session IS NOT NULL AND source_budget_micros IS NOT NULL AND source_budget_micros=0
        AND review_mode='SOURCE' AND skill_snapshot IS NOT NULL AND verification_context IS NULL
        AND specialist_release_id IS NOT NULL));
ALTER TABLE product_review_admissions DROP CONSTRAINT product_review_admissions_reserved_micros_check;
ALTER TABLE product_review_admissions ADD CONSTRAINT product_review_admissions_reserved_micros_check
    CHECK (reserved_micros > 0 OR (reserved_micros=0 AND route='chat' AND conversation_digest IS NOT NULL));

-- Provider-reported subsets are not extra tokens. Retain counts independently
-- of whether a completed, validated observation could be produced.
CREATE TABLE review_response_usage (
    job_id VARCHAR(64) NOT NULL,
    step INTEGER NOT NULL,
    ordinal INTEGER NOT NULL CHECK (ordinal > 0),
    model VARCHAR(80) NOT NULL,
    input_tokens INTEGER NOT NULL CHECK (input_tokens >= 0),
    output_tokens INTEGER NOT NULL CHECK (output_tokens >= 0),
    cached_tokens INTEGER CHECK (cached_tokens BETWEEN 0 AND input_tokens),
    reasoning_tokens INTEGER CHECK (reasoning_tokens BETWEEN 0 AND output_tokens),
    provider_completed BOOLEAN NOT NULL,
    uncached_quarter_micros BIGINT NOT NULL CHECK (uncached_quarter_micros >= 0),
    recorded_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY(job_id, step, ordinal),
    FOREIGN KEY(job_id, step) REFERENCES review_pilot_calls(job_id, step)
);

--changeset produs:7201 dbms:postgresql
REVOKE ALL PRIVILEGES ON review_tracking_sessions, review_response_usage FROM PUBLIC;
