--liquibase formatted sql
--changeset produs:5701
ALTER TABLE review_pilot_budget ADD COLUMN studio_seen_at BIGINT;
ALTER TABLE review_grants ADD COLUMN skill_snapshot TEXT;
ALTER TABLE review_grants DROP CONSTRAINT review_verification_area;
ALTER TABLE review_grants ADD CONSTRAINT review_verification_area CHECK (
    verification_context IS NULL OR (review_mode = 'SOURCE' AND review_areas IS NOT NULL
        AND review_areas NOT LIKE '%,%' AND review_areas NOT IN ('CONTROLS','SK_LIB_CONTROLS'))
);
ALTER TABLE review_grants DROP CONSTRAINT review_source_areas;
ALTER TABLE review_grants ALTER COLUMN review_areas TYPE VARCHAR(191);
-- SK_ names are resolved against the locked publication and grant, not a growing SQL enum.
ALTER TABLE review_grants ADD CONSTRAINT review_source_areas CHECK (
    (review_areas IS NULL AND skill_snapshot IS NULL) OR (
        review_areas IS NOT NULL AND review_mode = 'SOURCE'
        AND review_areas ~ '^[A-Z_]{2,31}(,[A-Z_]{2,31}){0,5}$'
        AND review_areas ~ '^(PERFORMANCE|RELIABILITY|MAINTAINABILITY|DEVOPS|ARCHITECTURE|CONTROLS|SQL_QUERIES|REQUEST_LATENCY|CODE_SIZE|FRONTEND_WEIGHT|DELIVERY_PIPELINE|LIVE_FUNCTIONS|FEATURE_GAPS|API_CONTRACTS|CRITICAL_FLOW|DATA_INTEGRITY|BUSINESS_RULES|TEST_GAPS|AI_CODE_CLEANUP|ERROR_RECOVERY|OBSERVABILITY|ENV_CONFIG|INTEGRATIONS|AI_QUALITY|PAYMENTS|RESOURCE_COST|SK_[A-Z]+(_[A-Z]+)*)(,(PERFORMANCE|RELIABILITY|MAINTAINABILITY|DEVOPS|ARCHITECTURE|CONTROLS|SQL_QUERIES|REQUEST_LATENCY|CODE_SIZE|FRONTEND_WEIGHT|DELIVERY_PIPELINE|LIVE_FUNCTIONS|FEATURE_GAPS|API_CONTRACTS|CRITICAL_FLOW|DATA_INTEGRITY|BUSINESS_RULES|TEST_GAPS|AI_CODE_CLEANUP|ERROR_RECOVERY|OBSERVABILITY|ENV_CONFIG|INTEGRATIONS|AI_QUALITY|PAYMENTS|RESOURCE_COST|SK_[A-Z]+(_[A-Z]+)*)){0,5}$'
        AND review_areas !~ '(^|,)([A-Z_]+),([A-Z_]+,)*\2(,|$)'
        AND (review_areas ~ '(^|,)SK_') = (skill_snapshot IS NOT NULL)
        AND (skill_snapshot IS NULL OR (method_digest IS NOT NULL AND length(skill_snapshot) BETWEEN 1 AND 100000))
        AND review_areas !~ '(^|,)SK_[A-Z](,|$)'
    )
);
