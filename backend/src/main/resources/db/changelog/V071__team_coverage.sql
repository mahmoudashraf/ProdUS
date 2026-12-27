--liquibase formatted sql
--changeset produs:7100
ALTER TABLE talent_requests ADD COLUMN quoted_lead_name VARCHAR(255);

-- Each opt-in is a fresh identity. Turning it back on cannot revive an old proposal.
CREATE TABLE team_coverage (
    id UUID PRIMARY KEY,
    team_id UUID NOT NULL REFERENCES teams(id),
    membership UUID NOT NULL REFERENCES team_members(id),
    member_updated TIMESTAMP NOT NULL,
    profile_id UUID NOT NULL REFERENCES talent_applications(id),
    profile_revision BIGINT NOT NULL,
    team_revision BIGINT NOT NULL,
    enabled BOOLEAN NOT NULL,
    UNIQUE (team_id,profile_id)
);

CREATE TABLE quote_roles (
    request_id UUID NOT NULL REFERENCES talent_requests(id),
    service_id UUID NOT NULL REFERENCES service_modules(id),
    contributor UUID NOT NULL REFERENCES users(id),
    contributor_name VARCHAR(255) NOT NULL,
    consent_id UUID NOT NULL,
    terms VARCHAR(500) NOT NULL,
    agreed BOOLEAN NOT NULL DEFAULT FALSE,
    agreed_at TIMESTAMP,
    evidence VARCHAR(1000),
    revision BIGINT NOT NULL DEFAULT 1,
    PRIMARY KEY(request_id,service_id)
);
CREATE INDEX quote_roles_by_contributor ON quote_roles(contributor,request_id);
