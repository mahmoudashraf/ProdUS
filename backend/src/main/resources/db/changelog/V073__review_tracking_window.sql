--liquibase formatted sql
--changeset produs:7300
-- A tracked start belongs to an owner and a scoped session, not a billing
-- month. Leave prior rows and the ordinary composite allowance FK intact.
ALTER TABLE review_allowance_starts ADD CONSTRAINT review_start_owner
    FOREIGN KEY (owner_id) REFERENCES users(id);
ALTER TABLE review_allowance_starts ADD CONSTRAINT review_start_billing_month
    CHECK (month_start IS NOT NULL OR tracking_session IS NOT NULL);
ALTER TABLE review_allowance_starts ALTER COLUMN month_start DROP NOT NULL;
