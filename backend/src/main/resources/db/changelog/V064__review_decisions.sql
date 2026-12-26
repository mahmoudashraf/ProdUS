--liquibase formatted sql
--changeset produs:6400
-- Receiver admission survives both the browser session and grant cleanup.
CREATE TABLE product_review_admissions (
    review_id UUID PRIMARY KEY REFERENCES product_review_runs(review_id) ON DELETE CASCADE,
    authority_hash VARCHAR(64) NOT NULL,
    profile_hash VARCHAR(64) NOT NULL,
    route VARCHAR(8) NOT NULL CHECK (route IN ('direct','chat')),
    request_digest VARCHAR(64) NOT NULL,
    conversation_digest VARCHAR(64),
    parent_goal VARCHAR(128),
    assignment_id VARCHAR(128),
    run_id VARCHAR(128),
    delegation_id VARCHAR(128),
    job_id VARCHAR(64),
    follow_ups INTEGER NOT NULL CHECK (follow_ups IN (0,1)),
    reserved_micros INTEGER NOT NULL CHECK (reserved_micros > 0),
    projection VARCHAR(8) NOT NULL CHECK (projection IN ('shadow','primary')),
    UNIQUE(authority_hash,route,request_digest),
    CHECK ((route='chat' AND conversation_digest IS NOT NULL)
        OR (route='direct' AND conversation_digest IS NULL AND parent_goal IS NULL AND assignment_id IS NULL))
);

-- Commands are already serialized by the owning grant lock. An event can authorize only one decision.
CREATE TABLE review_steers (
    grant_ref VARCHAR(64) NOT NULL,
    command_id VARCHAR(128) NOT NULL,
    event_id VARCHAR(64) NOT NULL UNIQUE,
    event_seq INTEGER NOT NULL CHECK (event_seq > 0),
    revision INTEGER NOT NULL CHECK (revision > 1 AND revision <= 7),
    operation VARCHAR(12) NOT NULL CHECK (operation IN ('ADVANCE','FOLLOW_UP','FINISH')),
    targets TEXT NOT NULL,
    PRIMARY KEY(grant_ref,revision),
    FOREIGN KEY(grant_ref,command_id) REFERENCES review_commands(grant_ref,command_id) ON DELETE CASCADE,
    UNIQUE(grant_ref,command_id),
    UNIQUE(grant_ref,event_seq)
);

-- No grants to the native worker for manager receipts or owner-facing dispositions.
CREATE TABLE product_review_revisions (
    review_id UUID NOT NULL REFERENCES product_review_runs(review_id) ON DELETE CASCADE,
    result_ref VARCHAR(128) NOT NULL,
    revision INTEGER NOT NULL CHECK(revision IN (1,2)),
    event_id VARCHAR(64) NOT NULL,
    event_seq INTEGER NOT NULL CHECK(event_seq > 0),
    event_digest VARCHAR(71) NOT NULL,
    base_step INTEGER NOT NULL CHECK(base_step BETWEEN 2 AND 7),
    item_index INTEGER NOT NULL CHECK(item_index IN (0,1)),
    contrary_refs TEXT NOT NULL,
    relation_detail TEXT,
    PRIMARY KEY(review_id,result_ref,revision),
    UNIQUE(review_id,base_step,item_index,revision)
);

CREATE TABLE product_review_outcomes (
    review_id UUID NOT NULL REFERENCES product_review_runs(review_id) ON DELETE CASCADE,
    revision INTEGER NOT NULL CHECK (revision IN (1,2)),
    terminal BOOLEAN NOT NULL,
    disposition VARCHAR(32) NOT NULL,
    body_digest VARCHAR(71) NOT NULL,
    receipt_id VARCHAR(64) NOT NULL UNIQUE,
    committed_ms BIGINT NOT NULL,
    received_ms BIGINT NOT NULL,
    decisions TEXT NOT NULL,
    PRIMARY KEY(review_id,revision)
);
