--liquibase formatted sql
--changeset produs:6500
-- A follow-up can add findings without mutating the original signed observation.
ALTER TABLE product_review_revisions DROP CONSTRAINT product_review_revisions_item_index_check;
ALTER TABLE product_review_revisions ADD CONSTRAINT product_review_revisions_item_index_check
    CHECK (item_index BETWEEN 0 AND 11);
ALTER TABLE product_review_revisions ADD COLUMN discovered_finding TEXT
    CHECK (discovered_finding IS NULL OR revision=1);
