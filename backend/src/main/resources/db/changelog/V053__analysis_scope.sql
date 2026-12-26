--liquibase formatted sql
--changeset produs:5300
-- product_profile_id is unique for product creation. A refresh has a separate, repeatable target.
ALTER TABLE product_creation_intents ADD COLUMN refresh_product_id UUID;
ALTER TABLE product_creation_intents ADD COLUMN refresh_version TIMESTAMP;
ALTER TABLE product_creation_intents ADD COLUMN opportunity_available BOOLEAN NOT NULL DEFAULT FALSE;
