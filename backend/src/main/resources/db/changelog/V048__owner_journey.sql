--liquibase formatted sql
--changeset produs:4800
CREATE TABLE owner_journeys (
 id UUID PRIMARY KEY, owner_id UUID NOT NULL REFERENCES users(id),
 product_id UUID REFERENCES product_profiles(id), slot VARCHAR(40) NOT NULL,
 revision INT NOT NULL, created_ms BIGINT NOT NULL, UNIQUE(owner_id,slot)
);
CREATE TABLE journey_entries (
 journey_id UUID NOT NULL REFERENCES owner_journeys(id), revision INT NOT NULL,
 command_id UUID NOT NULL, fingerprint VARCHAR(64) NOT NULL, actor UUID NOT NULL REFERENCES users(id),
 kind VARCHAR(40) NOT NULL, body TEXT NOT NULL, created_ms BIGINT NOT NULL,
 PRIMARY KEY(journey_id,revision), UNIQUE(journey_id,command_id)
);
CREATE TABLE journey_offers (
 provider UUID PRIMARY KEY REFERENCES users(id), revision INT NOT NULL,
 body TEXT NOT NULL, updated_ms BIGINT NOT NULL
);
CREATE TABLE journey_briefs (
 id UUID PRIMARY KEY, journey_id UUID NOT NULL REFERENCES owner_journeys(id),
 recipient UUID NOT NULL REFERENCES users(id), revision INT NOT NULL, state VARCHAR(30) NOT NULL,
 brief TEXT NOT NULL, proposal TEXT, feedback TEXT, updated_ms BIGINT NOT NULL
);
CREATE INDEX journey_recipient ON journey_briefs(recipient);
CREATE TABLE journey_attempts (
 journey_id UUID NOT NULL REFERENCES owner_journeys(id), trigger_id UUID NOT NULL,
 fingerprint VARCHAR(64) NOT NULL, status VARCHAR(26) NOT NULL, result TEXT,
 created_ms BIGINT NOT NULL, PRIMARY KEY(journey_id,trigger_id)
);
