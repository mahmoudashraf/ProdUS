-- Database owner only. Stop receiver and workers, back up and confirm LoomAI drain first.
-- psql -X -v direction=forward -v pilot=... -v binding=... -v subject=... \
--   -v reserved=... -v ceiling=... -f worker-capabilities.sql
-- Use direction=rollback only with the old matched binaries after a second drain.
\set ON_ERROR_STOP on
BEGIN;
SET LOCAL lock_timeout = '4s';
SET LOCAL statement_timeout = '20s';
SET LOCAL search_path = pg_catalog, public;
LOCK TABLE public.review_pilot_budget, public.review_allowances, public.review_grants,
    public.review_commands, public.review_pilot_calls, public.review_events IN ACCESS EXCLUSIVE MODE;
CREATE TEMP TABLE capability_transition ON COMMIT DROP AS
SELECT :'direction'::text AS direction, :'pilot'::text AS pilot, :'binding'::text AS binding,
       :'subject'::text AS subject, :'reserved'::int AS reserved, :'ceiling'::int AS ceiling;

DO $$
DECLARE
    expected record;
    prior public.review_pilot_budget%ROWTYPE;
    after_change public.review_pilot_budget%ROWTYPE;
    base text;
    previous text;
    studio text;
    destination text;
BEGIN
    SELECT * INTO STRICT expected FROM pg_temp.capability_transition;
    SELECT * INTO STRICT prior FROM public.review_pilot_budget;
    IF expected.direction NOT IN ('forward','rollback') OR expected.subject = ''
       OR prior.singleton <> 1 OR prior.pilot_id <> expected.pilot OR prior.binding_id <> expected.binding
       OR prior.reserved_micros <> expected.reserved OR prior.ceiling_micros <> expected.ceiling
       OR NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='public.review_pilot_budget'::regclass
                      AND tgname='nondecreasing' AND tgenabled='O' AND NOT tgisinternal)
       OR EXISTS (SELECT 1 FROM public.review_allowances WHERE expires_at_utc > now() AT TIME ZONE 'UTC')
       OR EXISTS (SELECT 1 FROM public.review_grants WHERE (NOT revoked AND expires_at>extract(epoch FROM now())*1000)
                  OR (job_state IN ('pending','running') AND outcome IS NULL))
       OR EXISTS (SELECT 1 FROM public.review_commands WHERE pending_refs IS NOT NULL)
       OR EXISTS (SELECT 1 FROM public.review_pilot_calls WHERE state='reserved')
       OR EXISTS (SELECT 1 FROM public.review_events WHERE due_at IS NOT NULL)
    THEN RAISE EXCEPTION 'Unexpected worker lock, usage or unfinished work'; END IF;

    -- Exact demos policy only. Do not accept an arbitrary replacement hash or null scope.
    base := encode(sha256(convert_to(array_to_json(ARRAY[expected.pilot, expected.binding, expected.subject,
        'owner-public-github-v1','repository-native-checkout-v2','gpt-5.4-mini'])::text,'UTF8')),'hex');
    previous := encode(sha256(convert_to(encode(sha256(convert_to(base ||
        ':eb305c078bb85363adf23fac868dad8f8e88c7dd18420f77806f3d79cffbb3af','UTF8')),'hex')
        || ':300000:140','UTF8')),'hex');
    studio := encode(sha256(convert_to(encode(sha256(convert_to(base ||
        ':studio-only:REPOSITORY_REVIEW','UTF8')),'hex') || ':300000:140','UTF8')),'hex');
    destination := CASE expected.direction WHEN 'forward' THEN studio ELSE previous END;
    IF prior.source_scope_hash IS DISTINCT FROM
        (CASE expected.direction WHEN 'forward' THEN previous ELSE studio END)
    THEN RAISE EXCEPTION 'Expected source policy not found'; END IF;

    ALTER TABLE public.review_pilot_budget DISABLE TRIGGER nondecreasing;
    UPDATE public.review_pilot_budget SET source_scope_hash=destination, source_last_seen=0,
        studio_seen_at=NULL WHERE singleton=1 RETURNING * INTO STRICT after_change;
    ALTER TABLE public.review_pilot_budget ENABLE TRIGGER nondecreasing;
    prior.source_scope_hash := destination;
    prior.source_last_seen := 0;
    prior.studio_seen_at := NULL;
    IF prior IS DISTINCT FROM after_change OR NOT EXISTS (
        SELECT 1 FROM pg_trigger WHERE tgrelid='public.review_pilot_budget'::regclass
        AND tgname='nondecreasing' AND tgenabled='O')
    THEN RAISE EXCEPTION 'Worker transition failed'; END IF;
    BEGIN
        UPDATE public.review_pilot_budget SET source_scope_hash=repeat('0',64) WHERE singleton=1;
        RAISE EXCEPTION 'Worker guard did not reject a scope change';
    EXCEPTION WHEN check_violation THEN
        IF SQLERRM <> 'review lock' THEN RAISE; END IF;
    END;
END $$;
COMMIT;
