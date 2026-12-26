--liquibase formatted sql
--changeset produs:6300
CREATE TABLE talent_activity (
    request_id UUID NOT NULL REFERENCES talent_requests(id),
    revision BIGINT NOT NULL,
    action VARCHAR(16) NOT NULL,
    recorded TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    detail VARCHAR(1600),
    PRIMARY KEY (request_id,revision)
);
-- Only the initial contact time is known for requests made before this migration.
INSERT INTO talent_activity(request_id,revision,action,recorded)
    SELECT id,1,'SEND',created FROM talent_requests;
