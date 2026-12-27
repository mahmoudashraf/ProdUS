--liquibase formatted sql
--changeset produs:7000
-- Only structured fields may appear on a discovery card. The private request stays owner-only.
CREATE TABLE release_opportunities (
    id UUID PRIMARY KEY,
    owner_id UUID NOT NULL REFERENCES users(id),
    product_id UUID NOT NULL REFERENCES product_profiles(id),
    service_ids VARCHAR(800) NOT NULL,
    template VARCHAR(16) NOT NULL CHECK (template IN ('speed','journey','recovery')),
    audience VARCHAR(12) NOT NULL CHECK (audience IN ('EITHER','EXPERT','TEAM')),
    due DATE NOT NULL,
    budget INTEGER,
    currency VARCHAR(3) NOT NULL,
    private_need TEXT NOT NULL,
    fix_service UUID REFERENCES service_modules(id),
    state VARCHAR(12) NOT NULL CHECK (state IN ('OPEN','CLOSED','SENT')),
    request_id UUID REFERENCES talent_requests(id),
    created TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX opportunity_board ON release_opportunities(state,due);
CREATE INDEX opportunity_owner ON release_opportunities(owner_id,created);

CREATE TABLE release_interest (
    id UUID PRIMARY KEY,
    opportunity UUID NOT NULL REFERENCES release_opportunities(id),
    provider UUID NOT NULL REFERENCES talent_applications(id),
    lead_id UUID NOT NULL REFERENCES users(id),
    profile_revision BIGINT NOT NULL,
    UNIQUE (opportunity,lead_id)
);
CREATE INDEX interest_by_lead ON release_interest(lead_id);
