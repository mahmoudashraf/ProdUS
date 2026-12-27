--liquibase formatted sql
--changeset produs:6600
CREATE TABLE milestone_contributions (
    id UUID PRIMARY KEY,
    milestone_id UUID NOT NULL REFERENCES milestones(id),
    owner_id UUID NOT NULL REFERENCES users(id),
    expert_id UUID NOT NULL REFERENCES users(id),
    profile_id UUID NOT NULL REFERENCES talent_applications(id),
    profile_revision BIGINT NOT NULL,
    expert_name VARCHAR(255) NOT NULL,
    shared_title TEXT NOT NULL,
    task VARCHAR(180) NOT NULL,
    proof VARCHAR(500) NOT NULL,
    state VARCHAR(20) NOT NULL CHECK (state IN
      ('INVITED','ACTIVE','SUBMITTED','CHANGES','VERIFIED','DECLINED','REMOVED','WITHDRAWN')),
    revision BIGINT NOT NULL,
    updated TIMESTAMP NOT NULL,
    CHECK (owner_id <> expert_id)
);
CREATE INDEX contribution_by_milestone ON milestone_contributions(milestone_id,owner_id);
CREATE INDEX contribution_by_expert ON milestone_contributions(expert_id,state);
CREATE TABLE contribution_events (
    contribution_id UUID NOT NULL REFERENCES milestone_contributions(id),
    revision BIGINT NOT NULL,
    actor_id UUID NOT NULL REFERENCES users(id),
    action VARCHAR(20) NOT NULL,
    note VARCHAR(1600),
    recorded TIMESTAMP NOT NULL,
    PRIMARY KEY (contribution_id,revision)
);
