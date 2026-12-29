-- psql -X -f ReviewBudgetMigration.sql against a disposable local PostgreSQL database.
\set ON_ERROR_STOP on
BEGIN;
CREATE SCHEMA review_budget_migration_test;
SET LOCAL search_path TO review_budget_migration_test;
CREATE TABLE users(id UUID PRIMARY KEY);
CREATE TABLE product_profiles(id UUID PRIMARY KEY);
CREATE TABLE scan_runs(id UUID PRIMARY KEY);
\ir ../../../../../main/resources/db/changelog/V035__loomai_review.sql
\ir ../../../../../main/resources/db/changelog/V037__review_pilot_budget.sql
\ir ../../../../../main/resources/db/changelog/V038__review_cli_turns.sql
\ir ../../../../../main/resources/db/changelog/V039__review_modes.sql
\ir ../../../../../main/resources/db/changelog/V040__review_evidence_reservation.sql
\ir ../../../../../main/resources/db/changelog/V043__review_allowance.sql
\ir ../../../../../main/resources/db/changelog/V045__review_areas.sql
INSERT INTO review_pilot_budget(singleton, pilot_id, binding_id, ceiling_micros, reserved_micros)
VALUES (1, 'fixture', 'scope-a', 1000000, 320000);
SAVEPOINT factory;

\ir ../../../../../main/resources/db/changelog/V049__engineering_review_areas.sql
DO $test$
BEGIN
    IF NOT EXISTS (SELECT FROM review_pilot_budget WHERE ceiling_micros=1000000 AND reserved_micros=320000)
    THEN RAISE EXCEPTION 'Migration changed the original ledger'; END IF;
    UPDATE review_pilot_budget SET ceiling_micros=2100000;
    BEGIN
        UPDATE review_pilot_budget SET ceiling_micros=2100001;
        RAISE EXCEPTION 'Factory ceiling is unbounded';
    EXCEPTION WHEN check_violation THEN NULL;
    END;
END
$test$;

ROLLBACK TO SAVEPOINT factory;
ALTER TABLE review_pilot_budget DROP CONSTRAINT review_pilot_budget_ceiling_micros_check;
ALTER TABLE review_pilot_budget ADD CONSTRAINT review_pilot_budget_ceiling_micros_check
    CHECK (ceiling_micros BETWEEN 1 AND 1000000 OR
           (ceiling_micros=3400000 AND singleton=1 AND binding_id='scope-a' AND pilot_id='fixture'));
UPDATE review_pilot_budget SET ceiling_micros=3400000, reserved_micros=2300000;
CREATE TEMP TABLE original_check AS
    SELECT oid AS original_oid, pg_get_constraintdef(oid) AS definition FROM pg_constraint
    WHERE conrelid='review_pilot_budget'::regclass AND conname='review_pilot_budget_ceiling_micros_check';
\ir ../../../../../main/resources/db/changelog/V049__engineering_review_areas.sql
DO $test$
BEGIN
    IF NOT EXISTS (SELECT FROM original_check JOIN pg_constraint ON original_oid=oid
                   WHERE definition=pg_get_constraintdef(oid))
    THEN RAISE EXCEPTION 'Scoped constraint was replaced'; END IF;
    IF NOT EXISTS (SELECT FROM review_pilot_budget WHERE ceiling_micros=3400000 AND reserved_micros=2300000)
    THEN RAISE EXCEPTION 'Migration changed the scoped ledger'; END IF;
    BEGIN
        UPDATE review_pilot_budget SET binding_id='scope-b';
        RAISE EXCEPTION 'Scoped exception transferred to another binding';
    EXCEPTION WHEN check_violation THEN NULL;
    END;
END
$test$;
\ir ../../../../../main/resources/db/changelog/V050__repository_verification.sql
INSERT INTO users VALUES ('00000000-0000-0000-0000-000000000001');
INSERT INTO product_profiles VALUES ('00000000-0000-0000-0000-000000000002');
INSERT INTO review_grants(grant_ref, binding_id, application_subject, owner_id, product_id,
                          evidence_ids, snapshot_ref, expires_at, review_mode, review_areas, source_budget_micros)
    SELECT 'original', 'scope-a', 'owner', users.id, product_profiles.id,
           '[]', 'snapshot', 1000, 'SOURCE', 'RELIABILITY,PERFORMANCE', 300000
    FROM users CROSS JOIN product_profiles;
\ir ../../../../../main/resources/db/changelog/V055__product_improvement_reviews.sql
DO $test$
DECLARE
    bad text;
BEGIN
    IF NOT EXISTS (SELECT FROM review_grants WHERE review_areas='RELIABILITY,PERFORMANCE' AND source_budget_micros=300000)
    THEN RAISE EXCEPTION 'Changed an existing grant'; END IF;
    UPDATE review_grants SET review_areas='MAINTAINABILITY,SQL_QUERIES,REQUEST_LATENCY,CODE_SIZE,FRONTEND_WEIGHT,DELIVERY_PIPELINE';
    FOREACH bad IN ARRAY ARRAY['SQL_QUERIES,PERFORMANCE,SQL_QUERIES', 'UNKNOWN',
        'DEVOPS,MAINTAINABILITY,SQL_QUERIES,REQUEST_LATENCY,CODE_SIZE,FRONTEND_WEIGHT,DELIVERY_PIPELINE']
    LOOP
        BEGIN
            UPDATE review_grants SET review_areas=bad;
            RAISE EXCEPTION 'Accepted bad review selection: %', bad;
        EXCEPTION WHEN check_violation THEN NULL;
        END;
    END LOOP;
    BEGIN
        UPDATE review_grants SET verification_context='{}';
        RAISE EXCEPTION 'Recheck accepted multiple areas';
    EXCEPTION WHEN check_violation THEN NULL;
    END;
    UPDATE review_grants SET verification_context='{}', review_areas='DELIVERY_PIPELINE';
    BEGIN
        UPDATE review_grants SET review_areas='CONTROLS';
        RAISE EXCEPTION 'Inventory accepted as recheck';
    EXCEPTION WHEN check_violation THEN NULL;
    END;
    BEGIN
        UPDATE review_grants SET source_budget_micros=2100001;
        RAISE EXCEPTION 'Source budget guard lost';
    EXCEPTION WHEN check_violation THEN NULL;
    END;
END
$test$;
\ir ../../../../../main/resources/db/changelog/V056__product_review_skills.sql
DO $test$
DECLARE
    area text;
BEGIN
    IF NOT EXISTS (SELECT FROM review_grants WHERE review_areas='DELIVERY_PIPELINE' AND verification_context='{}')
    THEN RAISE EXCEPTION 'Lost old recheck'; END IF;
    FOREACH area IN ARRAY ARRAY['LIVE_FUNCTIONS','FEATURE_GAPS','API_CONTRACTS','CRITICAL_FLOW','DATA_INTEGRITY','BUSINESS_RULES','TEST_GAPS','AI_CODE_CLEANUP','ERROR_RECOVERY','OBSERVABILITY','ENV_CONFIG','INTEGRATIONS','AI_QUALITY','PAYMENTS','RESOURCE_COST']
    LOOP
        UPDATE review_grants SET review_areas=area;
    END LOOP;
    FOREACH area IN ARRAY ARRAY['CONTROLS','LIVE_FUNCTIONS,FEATURE_GAPS','UNKNOWN']
    LOOP
        BEGIN
            UPDATE review_grants SET review_areas=area;
            RAISE EXCEPTION 'Invalid recheck: %', area;
        EXCEPTION WHEN check_violation THEN NULL;
        END;
    END LOOP;
    UPDATE review_grants SET verification_context=NULL,
        review_areas='DELIVERY_PIPELINE,REQUEST_LATENCY,FRONTEND_WEIGHT,AI_CODE_CLEANUP,DATA_INTEGRITY,BUSINESS_RULES';
    FOREACH area IN ARRAY ARRAY['LIVE_FUNCTIONS,DATA_INTEGRITY,LIVE_FUNCTIONS',
        'LIVE_FUNCTIONS,FEATURE_GAPS,API_CONTRACTS,CRITICAL_FLOW,DATA_INTEGRITY,BUSINESS_RULES,TEST_GAPS']
    LOOP
        BEGIN
            UPDATE review_grants SET review_areas=area;
            RAISE EXCEPTION 'Invalid selection: %', area;
        EXCEPTION WHEN check_violation THEN NULL;
        END;
    END LOOP;
END
$test$;
\ir ../../../../../main/resources/db/changelog/V047__review_method.sql
\ir ../../../../../main/resources/db/changelog/V057__skill_library.sql
\ir ../../../../../main/resources/db/changelog/V057__skill_studio.sql
\ir ../../../../../main/resources/db/changelog/V058__review_specialist.sql
DO $test$
DECLARE bad text;
BEGIN
    IF NOT EXISTS (SELECT FROM review_grants WHERE review_areas LIKE 'DELIVERY_PIPELINE,%' AND skill_snapshot IS NULL)
    THEN RAISE EXCEPTION 'Existing grant changed'; END IF;
    BEGIN
        UPDATE review_grants SET review_areas='SK_CACHE_POLICY';
        RAISE EXCEPTION 'Missing Studio snapshot';
    EXCEPTION WHEN check_violation THEN NULL;
    END;
    UPDATE review_grants SET review_areas='PERFORMANCE,SK_CACHE_POLICY',
        method_digest=repeat('a',64),skill_snapshot='["sample"]';
    FOREACH bad IN ARRAY ARRAY['PERFORMANCE','OVERVIEW,SK_CACHE_POLICY','SK_CACHE_POLICY,SK_CACHE_POLICY',
        'SK_CACHE_POLICY,DEVOPS,MAINTAINABILITY,SQL_QUERIES,REQUEST_LATENCY,CODE_SIZE,FRONTEND_WEIGHT']
    LOOP
        BEGIN
            UPDATE review_grants SET review_areas=bad;
            RAISE EXCEPTION 'Accepted bad Studio review: %', bad;
        EXCEPTION WHEN check_violation THEN NULL;
        END;
    END LOOP;
END
$test$;
CREATE TABLE scan_sources(id UUID PRIMARY KEY);
\ir ../../../../../main/resources/db/changelog/V060__product_review_findings.sql
\ir ../../../../../main/resources/db/changelog/V064__review_decisions.sql
\ir ../../../../../main/resources/db/changelog/V065__review_discovery.sql
\ir ../../../../../main/resources/db/changelog/V072__review_tracking.sql
DO $test$
DECLARE account UUID := '00000000-0000-0000-0000-000000000001';
BEGIN
    IF NOT EXISTS (SELECT FROM review_grants WHERE tracking_session IS NULL AND source_budget_micros=300000)
        OR NOT EXISTS (SELECT FROM review_pilot_budget WHERE reserved_micros=2300000)
    THEN RAISE EXCEPTION 'Tracking migration changed prior usage'; END IF;
    BEGIN
        UPDATE review_grants SET source_budget_micros=0;
        RAISE EXCEPTION 'Zero ordinary reservation';
    EXCEPTION WHEN check_violation THEN NULL;
    END;
    INSERT INTO review_allowances(owner_id,month_start,valid_from_utc,expires_at_utc,
        monthly_starts,daily_starts,monthly_worker_micros,daily_worker_micros,approval_ref)
        VALUES(account,'2026-10-01','2026-10-01','2026-10-02',2,2,1,1,'test');
    INSERT INTO review_tracking_sessions(session_digest,scope_digest,expires_at,approval_ref)
        VALUES(repeat('a',64),repeat('b',64),1,'test');
    INSERT INTO review_allowance_starts(owner_id,request_id,month_start,started_at_utc,worker_micros,tracking_session)
        VALUES(account,gen_random_uuid(),'2026-10-01','2026-10-01',0,repeat('a',64));
    BEGIN
        INSERT INTO review_allowance_starts(owner_id,request_id,month_start,started_at_utc,worker_micros,tracking_session)
            VALUES(account,gen_random_uuid(),'2026-10-01','2026-10-01',0,repeat('a',64));
        RAISE EXCEPTION 'Reused tracking session';
    EXCEPTION WHEN unique_violation THEN NULL;
    END;
    BEGIN
        UPDATE review_allowance_starts SET worker_micros=1;
        RAISE EXCEPTION 'Charged a tracking start';
    EXCEPTION WHEN check_violation THEN NULL;
    END;
END
$test$;
\ir ../../../../../main/resources/db/changelog/V073__review_tracking_window.sql
DO $test$
DECLARE account UUID := '00000000-0000-0000-0000-000000000001';
BEGIN
    IF NOT EXISTS (SELECT FROM review_allowance_starts WHERE owner_id=account
        AND tracking_session=repeat('a',64) AND month_start='2026-10-01' AND worker_micros=0)
    THEN RAISE EXCEPTION 'Lost prior tracked start'; END IF;
    INSERT INTO review_tracking_sessions(session_digest,scope_digest,expires_at,approval_ref)
        VALUES(repeat('c',64),repeat('d',64),1,'next');
    BEGIN
        INSERT INTO review_allowance_starts(owner_id,request_id,started_at_utc,worker_micros,tracking_session)
            VALUES(gen_random_uuid(),gen_random_uuid(),'2026-11-01',0,repeat('c',64));
        RAISE EXCEPTION 'Missing owner accepted';
    EXCEPTION WHEN foreign_key_violation THEN NULL;
    END;
    INSERT INTO review_allowance_starts(owner_id,request_id,started_at_utc,worker_micros,tracking_session)
        VALUES(account,gen_random_uuid(),'2026-11-01',0,repeat('c',64));
    BEGIN
        INSERT INTO review_allowance_starts(owner_id,request_id,started_at_utc,worker_micros)
            VALUES(account,gen_random_uuid(),'2026-11-01',1);
        RAISE EXCEPTION 'Ordinary start accepted without billing month';
    EXCEPTION WHEN check_violation THEN NULL;
    END;
    BEGIN
        INSERT INTO review_allowance_starts(owner_id,request_id,month_start,started_at_utc,worker_micros)
            VALUES(account,gen_random_uuid(),'2026-11-01','2026-11-01',1);
        RAISE EXCEPTION 'Ordinary start accepted without an allowance';
    EXCEPTION WHEN foreign_key_violation THEN NULL;
    END;
    BEGIN
        INSERT INTO review_allowance_starts(owner_id,request_id,started_at_utc,worker_micros,tracking_session)
            VALUES(account,gen_random_uuid(),'2026-11-02',0,repeat('c',64));
        RAISE EXCEPTION 'Reused tracking session without an allowance';
    EXCEPTION WHEN unique_violation THEN NULL;
    END;
END
$test$;
\ir ../../../../../main/resources/db/changelog/V059__private_engage.sql
\ir ../../../../../main/resources/db/changelog/V075__repository_chat.sql
DO $test$
BEGIN
    IF (SELECT count(*) FROM review_tracking_sessions WHERE conversation_digest IS NULL) <> 2
    THEN RAISE EXCEPTION 'Lost operator pins'; END IF;
    INSERT INTO review_tracking_sessions(session_digest,scope_digest,expires_at,conversation_digest)
        VALUES(repeat('1',64),repeat('2',64),1,repeat('3',64)),
              (repeat('4',64),repeat('2',64),1,repeat('3',64));
    BEGIN
        INSERT INTO review_tracking_sessions(session_digest,scope_digest,expires_at)
            VALUES(repeat('5',64),repeat('6',64),1);
        RAISE EXCEPTION 'Missing conversation accepted';
    EXCEPTION WHEN check_violation THEN NULL;
    END;
END
$test$;
ROLLBACK;
