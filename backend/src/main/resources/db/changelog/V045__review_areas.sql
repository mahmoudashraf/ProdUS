--liquibase formatted sql
--changeset produs:4500
-- Null retains the historical, manager-ordered two-area contract.
ALTER TABLE review_grants ADD COLUMN review_areas VARCHAR(32)
    CHECK (review_areas IS NULL OR (review_mode='SOURCE' AND review_areas IN
        ('PERFORMANCE','RELIABILITY','PERFORMANCE,RELIABILITY','RELIABILITY,PERFORMANCE')));
