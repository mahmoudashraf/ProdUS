--liquibase formatted sql
--changeset produs:6200
-- Null for a standalone service request, including agreements made before linked fixes.
ALTER TABLE talent_requests ADD COLUMN fix_service_id UUID REFERENCES service_modules(id);
