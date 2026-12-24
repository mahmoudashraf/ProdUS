--liquibase formatted sql
--changeset produs:5500 dbms:postgresql splitStatements:false
-- V050 has an inline check. Match the actual column, not the generated
-- constraint number (the adjacent check protects the source budget).
DO $migration$
DECLARE
    verification_check name;
BEGIN
    SELECT conname INTO STRICT verification_check FROM pg_catalog.pg_constraint
    WHERE conrelid = 'review_grants'::regclass AND contype = 'c'
      AND pg_catalog.pg_get_expr(conbin, conrelid) LIKE '%verification_context%';
    EXECUTE format('ALTER TABLE review_grants RENAME CONSTRAINT %I TO review_verification_area', verification_check);
END
$migration$;

--changeset produs:5501
ALTER TABLE review_grants DROP CONSTRAINT review_verification_area;
ALTER TABLE review_grants DROP CONSTRAINT review_source_areas;
ALTER TABLE review_grants ALTER COLUMN review_areas TYPE VARCHAR(128);
ALTER TABLE review_commands ALTER COLUMN cli_phase TYPE VARCHAR(32);
ALTER TABLE review_pilot_calls ALTER COLUMN cli_phase TYPE VARCHAR(32);
ALTER TABLE review_grants ADD CONSTRAINT review_source_areas CHECK (
    review_areas IS NULL OR (
        review_mode = 'SOURCE'
        AND review_areas ~ '^(PERFORMANCE|RELIABILITY|MAINTAINABILITY|DEVOPS|ARCHITECTURE|CONTROLS|SQL_QUERIES|REQUEST_LATENCY|CODE_SIZE|FRONTEND_WEIGHT|DELIVERY_PIPELINE)(,(PERFORMANCE|RELIABILITY|MAINTAINABILITY|DEVOPS|ARCHITECTURE|CONTROLS|SQL_QUERIES|REQUEST_LATENCY|CODE_SIZE|FRONTEND_WEIGHT|DELIVERY_PIPELINE)){0,5}$'
        AND review_areas !~ '(^|,)([A-Z_]+),([A-Z_]+,)*\2(,|$)'
    )
);
ALTER TABLE review_grants ADD CONSTRAINT review_verification_area CHECK (
    verification_context IS NULL OR (
        review_mode = 'SOURCE' AND review_areas IS NOT NULL
        AND review_areas IN ('PERFORMANCE','RELIABILITY','MAINTAINABILITY','DEVOPS','ARCHITECTURE',
            'SQL_QUERIES','REQUEST_LATENCY','CODE_SIZE','FRONTEND_WEIGHT','DELIVERY_PIPELINE')
    )
);
