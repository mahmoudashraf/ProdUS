--liquibase formatted sql
--changeset produs:5200
-- A null snapshot preserves the live behaviour of previously issued links.
ALTER TABLE product_share_links ADD COLUMN public_snapshot_json TEXT;
