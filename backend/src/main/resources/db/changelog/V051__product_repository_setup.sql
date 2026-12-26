--liquibase formatted sql
--changeset produs:5100
-- Short-lived verification. A setup is not a product and cannot start a review.
CREATE TABLE product_repository_setup (
    id UUID PRIMARY KEY,
    owner_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expires_at BIGINT NOT NULL,
    state_hash VARCHAR(64),
    challenge VARCHAR(43),
    callback_until BIGINT,
    link_id UUID,
    github_id BIGINT,
    login VARCHAR(100),
    sealed_tokens TEXT,
    repository_name VARCHAR(250),
    branch VARCHAR(180),
    revision VARCHAR(40),
    private_id BIGINT,
    verification UUID UNIQUE
);
CREATE INDEX product_setup_expiry ON product_repository_setup(expires_at);
