--liquibase formatted sql
--changeset produs:4600
CREATE TABLE review_github_links (
    owner_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    product_id UUID NOT NULL REFERENCES product_profiles(id) ON DELETE CASCADE,
    link_id UUID NOT NULL UNIQUE,
    github_id BIGINT NOT NULL,
    login VARCHAR(100) NOT NULL,
    sealed_tokens TEXT NOT NULL,
    PRIMARY KEY (owner_id,product_id)
);
CREATE TABLE review_github_attempts (
    state_hash VARCHAR(64) PRIMARY KEY,
    owner_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    product_id UUID NOT NULL REFERENCES product_profiles(id) ON DELETE CASCADE,
    challenge VARCHAR(43) NOT NULL,
    expires_at BIGINT NOT NULL
);
CREATE INDEX review_github_attempt_expiry ON review_github_attempts(expires_at);
