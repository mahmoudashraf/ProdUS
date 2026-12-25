--liquibase formatted sql
--changeset produs:5900
-- Receiver only. No grants, browser credentials or objectives in message receipts.
CREATE TABLE engage_conversations (
    conversation_id VARCHAR(36) PRIMARY KEY,
    owner_id UUID NOT NULL,
    login_hash VARCHAR(64) NOT NULL UNIQUE,
    cookie_hash VARCHAR(64) NOT NULL UNIQUE,
    expires_at BIGINT NOT NULL,
    target_hash VARCHAR(64) NOT NULL,
    work_id VARCHAR(128),
    last_work_id VARCHAR(128),
    last_result TEXT,
    pending_key VARCHAR(120),
    assignment_scope VARCHAR(75),
    work_grant VARCHAR(128)
);
CREATE TABLE engage_approvals (
    conversation_id VARCHAR(36) PRIMARY KEY REFERENCES engage_conversations ON DELETE CASCADE,
    handle_hash VARCHAR(64) NOT NULL UNIQUE,
    decision_id VARCHAR(36) NOT NULL,
    question TEXT,
    question_hash VARCHAR(64) NOT NULL,
    expires_at BIGINT NOT NULL,
    decision VARCHAR(10) NOT NULL CHECK (decision IN ('PENDING','APPROVED','DECLINED')),
    selection TEXT,
    bound_key VARCHAR(120)
);
CREATE TABLE engage_requests (
    conversation_id VARCHAR(36) NOT NULL REFERENCES engage_conversations ON DELETE CASCADE,
    request_key VARCHAR(120) NOT NULL,
    body_hash VARCHAR(64) NOT NULL,
    reply TEXT,
    PRIMARY KEY (conversation_id, request_key)
);
