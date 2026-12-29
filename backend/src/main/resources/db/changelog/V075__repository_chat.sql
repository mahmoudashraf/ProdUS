--liquibase formatted sql
--changeset produs:7500
-- A linked repository can authorize many messages. Each still has one immutable
-- admission. Keep the original one-shot operator pins in their own namespace.
ALTER TABLE engage_conversations ADD COLUMN repository_binding VARCHAR(64);
ALTER TABLE review_tracking_sessions ADD COLUMN conversation_digest VARCHAR(64);
ALTER TABLE review_tracking_sessions ALTER COLUMN approval_ref SET DEFAULT 'repository-access-v1';
ALTER TABLE review_tracking_sessions ADD CONSTRAINT review_tracking_origin CHECK (
    (conversation_digest IS NULL AND approval_ref <> 'repository-access-v1') OR
    (conversation_digest IS NOT NULL AND conversation_digest ~ '^[0-9a-f]{64}$'
        AND conversation_digest <> session_digest AND approval_ref = 'repository-access-v1')
);
