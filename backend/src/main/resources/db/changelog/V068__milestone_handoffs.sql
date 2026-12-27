--liquibase formatted sql
--changeset produs:6800
CREATE TABLE milestone_handoffs (
    id UUID PRIMARY KEY,
    milestone_id UUID NOT NULL REFERENCES milestones(id),
    owner_id UUID NOT NULL REFERENCES users(id),
    lead_task UUID NOT NULL REFERENCES milestone_contributions(id),
    review_task UUID NOT NULL REFERENCES milestone_contributions(id),
    goal VARCHAR(420) NOT NULL,
    lead_accepted BOOLEAN NOT NULL DEFAULT FALSE,
    review_accepted BOOLEAN NOT NULL DEFAULT FALSE,
    state VARCHAR(16) NOT NULL CHECK (state IN
      ('PROPOSED','WORKING','REVIEW','READY','DELIVERED','ACCEPTED','CLOSED')),
    revision BIGINT NOT NULL,
    updated TIMESTAMP NOT NULL,
    CHECK (lead_task <> review_task)
);
CREATE INDEX handoff_milestone ON milestone_handoffs(milestone_id,owner_id);
CREATE INDEX handoff_lead ON milestone_handoffs(lead_task);
CREATE INDEX handoff_reviewer ON milestone_handoffs(review_task);
CREATE TABLE handoff_events (
    handoff_id UUID NOT NULL REFERENCES milestone_handoffs(id),
    revision BIGINT NOT NULL,
    actor_role VARCHAR(10) NOT NULL CHECK (actor_role IN ('OWNER','LEAD','REVIEWER')),
    action VARCHAR(16) NOT NULL,
    note VARCHAR(900),
    recorded TIMESTAMP NOT NULL,
    PRIMARY KEY (handoff_id,revision)
);
