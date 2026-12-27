--liquibase formatted sql
--changeset produs:6900
-- No delivery text is copied. The optional handoff key is private to the approval process.
CREATE TABLE knowledge_posts (
    id UUID PRIMARY KEY,
    kind VARCHAR(12) NOT NULL CHECK (kind IN ('QUESTION','ANSWER','EXAMPLE')),
    service_id UUID NOT NULL REFERENCES service_modules(id),
    author_id UUID NOT NULL REFERENCES users(id),
    question_id UUID REFERENCES knowledge_posts(id),
    question_version BIGINT,
    handoff_id UUID REFERENCES milestone_handoffs(id),
    audience VARCHAR(10) NOT NULL CHECK (audience IN ('ENROLLED','PEERS')),
    title VARCHAR(140) NOT NULL,
    problem VARCHAR(600) NOT NULL,
    approach VARCHAR(900) NOT NULL,
    proof VARCHAR(600) NOT NULL,
    steps VARCHAR(1400) NOT NULL,
    state VARCHAR(16) NOT NULL CHECK (state IN
       ('DRAFT','CONSENT','IN_REVIEW','PUBLISHED','REPORTED','RETURNED','APPEALED','REMOVED')),
    content_version BIGINT NOT NULL,
    revision BIGINT NOT NULL,
    feedback VARCHAR(400),
    updated TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CHECK ((kind='ANSWER')=(question_id IS NOT NULL)),
    CHECK (handoff_id IS NULL OR kind='EXAMPLE')
);
CREATE INDEX knowledge_service ON knowledge_posts(service_id,state,updated);
CREATE INDEX knowledge_author ON knowledge_posts(author_id,updated);
CREATE INDEX knowledge_question ON knowledge_posts(question_id,question_version);

CREATE TABLE knowledge_credits (
    post_id UUID NOT NULL REFERENCES knowledge_posts(id),
    contributor UUID NOT NULL REFERENCES users(id),
    credit_role VARCHAR(12) NOT NULL,
    display_name VARCHAR(100) NOT NULL,
    approved BOOLEAN NOT NULL,
    PRIMARY KEY(post_id,contributor)
);
CREATE INDEX knowledge_by_contributor ON knowledge_credits(contributor,post_id);

CREATE TABLE knowledge_decisions (
    post_id UUID NOT NULL REFERENCES knowledge_posts(id),
    revision BIGINT NOT NULL,
    actor_id UUID NOT NULL REFERENCES users(id),
    action VARCHAR(16) NOT NULL,
    reason VARCHAR(400),
    recorded TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY(post_id,revision)
);

CREATE TABLE milestone_checklists (
    id UUID PRIMARY KEY,
    owner_id UUID NOT NULL REFERENCES users(id),
    milestone_id UUID NOT NULL REFERENCES milestones(id),
    post_id UUID NOT NULL REFERENCES knowledge_posts(id),
    source_version BIGINT NOT NULL,
    steps VARCHAR(1400) NOT NULL,
    checked VARCHAR(32) NOT NULL,
    revision BIGINT NOT NULL,
    UNIQUE(milestone_id,post_id)
);
