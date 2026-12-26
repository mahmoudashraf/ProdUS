--liquibase formatted sql
--changeset produs:6100
CREATE TABLE talent_policy (
    id INTEGER PRIMARY KEY CHECK (id=1),
    curated_only BOOLEAN NOT NULL,
    revision BIGINT NOT NULL
);
INSERT INTO talent_policy VALUES (1, TRUE, 0);

CREATE TABLE talent_enrollment (
    user_id UUID PRIMARY KEY REFERENCES users(id),
    linkedin_subject VARCHAR(255) NOT NULL UNIQUE,
    enrolled_at TIMESTAMP NOT NULL
);
CREATE TABLE talent_invitations (
    user_id UUID PRIMARY KEY REFERENCES users(id),
    invited_by UUID NOT NULL REFERENCES users(id),
    invited_at TIMESTAMP NOT NULL
);
-- ID is the original expert_profile or team ID, not a public user ID.
CREATE TABLE talent_applications (
    id UUID PRIMARY KEY,
    lead UUID NOT NULL REFERENCES users(id),
    team BOOLEAN NOT NULL,
    state VARCHAR(32) NOT NULL,
    curated BOOLEAN NOT NULL,
    opted_in BOOLEAN NOT NULL,
    capacity INTEGER NOT NULL,
    starts DATE NOT NULL,
    until_date DATE NOT NULL,
    currency VARCHAR(3) NOT NULL,
    fee INTEGER,
    portfolio VARCHAR(255) NOT NULL,
    experience VARCHAR(1000) NOT NULL,
    skills VARCHAR(500) NOT NULL,
    services VARCHAR(800) NOT NULL,
    note VARCHAR(500),
    revision BIGINT NOT NULL,
    updated TIMESTAMP NOT NULL
);
CREATE INDEX talent_by_lead ON talent_applications(lead);
CREATE INDEX talent_by_state ON talent_applications(state,curated);
CREATE TABLE talent_decisions (
    id UUID PRIMARY KEY,
    actor UUID NOT NULL REFERENCES users(id),
    subject_id UUID,
    action VARCHAR(32) NOT NULL,
    note VARCHAR(500),
    recorded TIMESTAMP NOT NULL
);
CREATE TABLE talent_requests (
    id UUID PRIMARY KEY,
    owner_id UUID NOT NULL REFERENCES users(id),
    product_id UUID NOT NULL REFERENCES product_profiles(id),
    candidate UUID NOT NULL REFERENCES talent_applications(id),
    lead UUID NOT NULL REFERENCES users(id),
    provider_name VARCHAR(255) NOT NULL,
    provider_revision BIGINT NOT NULL,
    service_ids VARCHAR(800) NOT NULL,
    outcome VARCHAR(800) NOT NULL,
    proof VARCHAR(500) NOT NULL,
    stack VARCHAR(300),
    due DATE NOT NULL,
    budget INTEGER,
    currency VARCHAR(3) NOT NULL,
    finding VARCHAR(128),
    state VARCHAR(24) NOT NULL,
    scope VARCHAR(1000),
    total INTEGER,
    valid_until DATE,
    workspace_id UUID REFERENCES project_workspaces(id),
    delivery VARCHAR(1600),
    response VARCHAR(500),
    created TIMESTAMP NOT NULL,
    revision BIGINT NOT NULL
);
CREATE INDEX talent_work_by_lead ON talent_requests(lead,state);
CREATE INDEX talent_work_by_owner ON talent_requests(owner_id,product_id);
CREATE INDEX talent_work_by_candidate ON talent_requests(candidate,state);
