--liquibase formatted sql
--changeset produs:7400
-- The Brain owns message text. No login, approval, or execution permission travels with a link.
CREATE TABLE engage_history (
    owner_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    product_id UUID NOT NULL REFERENCES product_profiles(id) ON DELETE CASCADE,
    brain_hash VARCHAR(64) NOT NULL,
    conversation_id VARCHAR(36) NOT NULL,
    work_id VARCHAR(128) NOT NULL,
    request_key VARCHAR(120) NOT NULL,
    answer_hash VARCHAR(64) NOT NULL,
    completed_at BIGINT NOT NULL,
    PRIMARY KEY (conversation_id, work_id)
);
CREATE INDEX engage_history_owner ON engage_history(owner_id, product_id, brain_hash, completed_at);
