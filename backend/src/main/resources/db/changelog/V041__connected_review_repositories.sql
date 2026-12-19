--liquibase formatted sql
--changeset produs:4100
-- Only current pins are addressable. Superseded scan sources stay revoked for existing references.
CREATE TABLE connected_review_repositories (
    source_id UUID PRIMARY KEY REFERENCES scan_sources(id) ON DELETE CASCADE,
    owner_id UUID NOT NULL REFERENCES users(id),
    product_id UUID NOT NULL REFERENCES product_profiles(id),
    provider VARCHAR(16) NOT NULL CHECK (provider = 'GITHUB'),
    repository_name VARCHAR(250) NOT NULL,
    branch VARCHAR(180) NOT NULL,
    revision VARCHAR(40) NOT NULL CHECK (CHAR_LENGTH(revision) = 40),
    evidence_id UUID NOT NULL UNIQUE,
    updated_at BIGINT NOT NULL,
    UNIQUE (owner_id, product_id, provider, repository_name)
);
