--liquibase formatted sql
--changeset produs:4300
-- Operator inserts only. The application role must not own these tables.
CREATE TABLE review_allowances (
    owner_id UUID NOT NULL REFERENCES users(id),
    month_start DATE NOT NULL CHECK (EXTRACT(DAY FROM month_start) = 1),
    valid_from_utc TIMESTAMP NOT NULL,
    expires_at_utc TIMESTAMP NOT NULL,
    monthly_starts INT NOT NULL CHECK (monthly_starts > 0),
    daily_starts INT NOT NULL CHECK (daily_starts BETWEEN 1 AND monthly_starts),
    monthly_worker_micros INT NOT NULL CHECK (monthly_worker_micros BETWEEN 1 AND 1000000),
    daily_worker_micros INT NOT NULL CHECK (daily_worker_micros BETWEEN 1 AND monthly_worker_micros),
    approval_ref VARCHAR(128) NOT NULL CHECK (CHAR_LENGTH(TRIM(approval_ref)) > 0),
    provisioned_by VARCHAR(128) DEFAULT SESSION_USER NOT NULL,
    provisioned_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL,
    PRIMARY KEY (owner_id, month_start),
    CHECK (valid_from_utc >= month_start AND valid_from_utc < expires_at_utc
        AND expires_at_utc <= month_start + INTERVAL '1' MONTH)
);

-- One manager start and the full worker reservation. Grant cleanup never refunds either.
CREATE TABLE review_allowance_starts (
    owner_id UUID NOT NULL,
    request_id UUID NOT NULL,
    month_start DATE NOT NULL,
    started_at_utc TIMESTAMP NOT NULL,
    worker_micros INT NOT NULL CHECK (worker_micros BETWEEN 1 AND 1000000),
    PRIMARY KEY (owner_id, request_id),
    FOREIGN KEY (owner_id, month_start) REFERENCES review_allowances(owner_id, month_start),
    CHECK (started_at_utc >= month_start AND started_at_utc < month_start + INTERVAL '1' MONTH)
);
CREATE INDEX review_allowance_usage ON review_allowance_starts(owner_id, started_at_utc);

REVOKE ALL PRIVILEGES ON review_allowances, review_allowance_starts FROM PUBLIC;
