--liquibase formatted sql
--changeset produs:6700
-- Preserve rights of existing service staff. New peer memberships are explicitly roster-only.
ALTER TABLE team_members ADD COLUMN IF NOT EXISTS roster_only BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE team_members ADD COLUMN IF NOT EXISTS responsibility VARCHAR(90);
ALTER TABLE team_invitations ADD COLUMN IF NOT EXISTS recipient_id UUID REFERENCES users(id);
ALTER TABLE team_invitations ADD COLUMN IF NOT EXISTS expires_at TIMESTAMP;
CREATE INDEX invite_recipient ON team_invitations(recipient_id,status);

CREATE TABLE peer_preferences (
    profile_id UUID PRIMARY KEY REFERENCES talent_applications(id),
    teaming BOOLEAN NOT NULL,
    contact BOOLEAN NOT NULL,
    teammate_requests BOOLEAN NOT NULL DEFAULT FALSE,
    revision BIGINT NOT NULL,
    profile_revision BIGINT NOT NULL
);

CREATE TABLE peer_openings (
    id UUID PRIMARY KEY,
    team_id UUID NOT NULL REFERENCES teams(id),
    manager_id UUID NOT NULL REFERENCES users(id),
    lead_revision BIGINT NOT NULL,
    team_name VARCHAR(100) NOT NULL,
    title VARCHAR(90) NOT NULL,
    outcome VARCHAR(500) NOT NULL,
    required_skills VARCHAR(180) NOT NULL,
    helpful_skills VARCHAR(180) NOT NULL,
    overlap_hours VARCHAR(100) NOT NULL,
    demonstrate VARCHAR(250) NOT NULL,
    closes DATE NOT NULL,
    state VARCHAR(12) NOT NULL CHECK(state IN ('OPEN','CLOSED','FILLED')),
    created TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX openings_team ON peer_openings(team_id,state);
CREATE INDEX openings_live ON peer_openings(state,closes);

CREATE TABLE peer_applications (
    id UUID PRIMARY KEY,
    opening_id UUID NOT NULL REFERENCES peer_openings(id),
    applicant_id UUID NOT NULL REFERENCES users(id),
    applicant_profile UUID NOT NULL REFERENCES talent_applications(id),
    applicant_revision BIGINT NOT NULL,
    state VARCHAR(16) NOT NULL CHECK(state IN ('INVITED','APPLIED','JOINED','DECLINED','WITHDRAWN','CLOSED')),
    message VARCHAR(600) NOT NULL,
    revision BIGINT NOT NULL,
    practice VARCHAR(12) CHECK(practice IN ('PROPOSED','ACTIVE','ENDED','COMPLETED')),
    proposed_by_lead BOOLEAN,
    practice_until TIMESTAMP,
    updated TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(opening_id,applicant_id)
);
CREATE INDEX applications_member ON peer_applications(applicant_id,state);

CREATE TABLE peer_messages (
    application_id UUID NOT NULL REFERENCES peer_applications(id),
    revision BIGINT NOT NULL,
    from_lead BOOLEAN NOT NULL,
    body VARCHAR(600) NOT NULL,
    created TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY(application_id,revision)
);

CREATE TABLE peer_blocks (
    blocker UUID NOT NULL REFERENCES users(id),
    blocked UUID NOT NULL REFERENCES users(id),
    PRIMARY KEY(blocker,blocked)
);
CREATE TABLE peer_reports (
    id UUID PRIMARY KEY,
    reporter UUID NOT NULL REFERENCES users(id),
    opening_id UUID NOT NULL REFERENCES peer_openings(id),
    application_id UUID REFERENCES peer_applications(id),
    detail VARCHAR(500) NOT NULL,
    created TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    resolved BOOLEAN NOT NULL DEFAULT FALSE
);
