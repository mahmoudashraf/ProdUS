'use client';
import ArrowBack from '@mui/icons-material/ArrowBack';
import { Alert, Box, Button, Stack, Typography, LinearProgress } from '@mui/material';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';

import useAuth from '@/hooks/useAuth';
import apiClient from '@/lib/api-client';

import { getJson } from '../api';
import {
  hasPlanningWindow,
  planningDeadline,
  repositoriesPath,
  reviewPath,
  type ReviewReport,
  type ReviewRepositories,
} from '../review/reviewModel';
import { inventoryOnlyForPlanning } from '../review/sourceFindings';

import Assist from './Assist';
import { FormMemory } from './Controls';
import {
  last,
  names,
  ownerNoteAreas,
  ownerNotesLabel,
  pathFor,
  apiFor,
  type Context,
  type Entry,
  type Fields,
  type Journey,
} from './journey';
import { Overview, History } from './Overview';
import { ReviewPlanning } from './ReviewPlanning';
import { Support, SupportHint } from './Support';
import { Validation } from './Validation';
import { Work } from './Work';
import { CustomerTrial, DecisionSummary } from './Outcomes';

// Saved work and proof belong to the journal, even after a repository refresh retires its report.
const journalOnly = (step: string) =>
  ['apply', 'proof', 'history', 'entry'].includes(step.split(':')[0]!) ||
  step.startsWith('fact:proof');

export default function JourneyPage() {
  const { user } = useAuth();
  const params = useParams<{ id?: string }>();
  const product = params?.id || '';
  if (!user) return null;
  return <View key={user.id + ':' + product} owner={user.id} product={product} />;
}
function View({ owner, product }: { owner: string; product: string }) {
  const search = useSearchParams();
  const router = useRouter();
  const client = useQueryClient();
  const step = search?.get('step') || 'home';
  const ref = journalOnly(step) ? '' : search?.get('review') || '';
  const ownerNotes = ['findings', 'goal'].includes(step) && search?.get('basis') === 'owner';
  const origin = search?.get('from') || 'home';
  const drafts = useRef(new Map<string, Fields>());
  const [question, setQuestion] = useState('');
  const [specialist, setSpecialist] = useState({ role: '', style: '', selected: '' });
  const key = ['journey', owner, product];
  const query = useQuery({
    queryKey: key,
    queryFn: () => getJson<Journey>(apiFor(product)),
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
  });
  const report = useQuery({
    queryKey: ['journey-review', owner, product, ref],
    queryFn: () => getJson<ReviewReport>(reviewPath + '/' + encodeURIComponent(ref)),
    enabled: !!product && !!ref && query.data?.product === product && !!query.data.flags.enabled,
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
  });
  const j = query.data;
  const review =
    !report.isError &&
    report.data?.productId === product &&
    report.data.ref === ref &&
    report.data.outcome === 'completed' &&
    !report.data.awaitingFinal
      ? report.data
      : undefined;
  const connections = useQuery({
    queryKey: ['review-repositories', product],
    queryFn: () =>
      getJson<ReviewRepositories>(
        repositoriesPath + '?' + new URLSearchParams({ productId: product })
      ),
    enabled: ownerNotes && !!review && !!j?.flags.drafts,
    gcTime: 0,
    retry: false,
  });
  const ownerAreas =
    ownerNotes && review && connections.isSuccess ? ownerNoteAreas(review, connections.data) : [];
  const expiresAt = report.data?.archived ? undefined : report.data?.expiresAt;
  useEffect(() => {
    if (!expiresAt || expiresAt <= Date.now() || !report.data?.reviewAreas?.includes('CONTROLS'))
      return;
    const timer = window.setTimeout(() => {
      void client.invalidateQueries({ queryKey: ['journey-review', owner, product, ref] });
      void client.invalidateQueries({ queryKey: ['journey', owner, product] });
    }, expiresAt - Date.now());
    return () => window.clearTimeout(timer);
  }, [client, expiresAt, owner, product, ref, report.data?.reviewAreas]);
  const active = useRef(true);
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);
  const path = (to: string) => {
    const p = new URLSearchParams();
    if (to !== 'home') p.set('step', to);
    if (['help', 'brief', 'responses'].includes(to)) {
      const from = ['help', 'brief', 'responses'].includes(step) ? origin : step;
      if (from !== 'home') p.set('from', from);
    }
    if (ref && !journalOnly(to) && (!ownerNotes || ['findings', 'goal'].includes(to))) {
      p.set('review', ref);
      if (ownerNotes) p.set('basis', 'owner');
    }
    const params = p.toString();
    return pathFor(product) + (params ? '?' + params : '');
  };
  const go = (to: string) => {
    if (to === 'help' && !['brief', 'responses'].includes(step))
      setSpecialist({ role: '', style: '', selected: '' });
    router.push(path(to));
  };
  const mutation = useMutation({
    retry: false,
    mutationFn: async ({ kind, data }: { kind: string; data: Fields; after: string }) => {
      const body = { command: crypto.randomUUID(), version: j?.version ?? 0, kind, data };
      const url = j?.id
        ? '/journeys/' + j.id + (kind === 'assistance' ? '/assist' : '')
        : apiFor(product);
      try {
        return (await apiClient.post<Entry>(url, body, { timeout: 145000 })).data;
      } catch (error) {
        // Recover a committed journal write. Never replay an effect or charge on timeout.
        if (!j?.id || kind === 'product') throw error;
        const current = await getJson<Journey>(apiFor(product));
        const receipt =
          current.id === j.id &&
          current.product === j.product &&
          current.entries.find(
            e => e.kind === kind && e.command === body.command && e.version === body.version + 1
          );
        if (!receipt) throw error;
        return receipt;
      }
    },
    onSuccess: async (entry, { after, kind }) => {
      for (const k of drafts.current.keys())
        if (k.startsWith(step + ':') && kind !== 'brief') drafts.current.delete(k);
      if (kind === 'goal') setQuestion('');
      await client.invalidateQueries({ queryKey: key });
      if (!active.current) return;
      if (kind === 'product') {
        await client.invalidateQueries({ queryKey: ['products'] });
        router.replace(pathFor(String(entry.data.product)));
        return;
      }
      if (kind === 'apply') await client.invalidateQueries({ queryKey: ['workspaces'] });
      if (kind === 'goal' && after === 'help') router.replace(path('help'));
      else
        go(
          kind === 'goal' && ref ? (ownerNotes || step === 'findings' ? 'findings' : 'plan') : after
        );
    },
  });
  if (query.isLoading) return <LinearProgress />;
  if (!j?.flags.enabled || query.isError || (product && j.product !== product))
    return (
      <Alert severity="warning">
        This decision is unavailable. <Link href="/dashboard">Home</Link>
      </Alert>
    );
  const [requested, version] = step.split(':');
  const proofReturn = /^fact:proof(?::[0-9]+:[a-zA-Z0-9-]+)?$/.test(step) ? step.slice(5) : '';
  const page = !j.id && requested !== 'help' ? 'goal' : requested || 'home';
  const source = j.entries.find(
    e =>
      e.version === Number(version) &&
      (page === 'entry' ||
        e.kind === page ||
        (e.kind === 'assistance' &&
          e.data.status === 'draft' &&
          ((page === 'experiment' &&
            e.data.task === 'journey-experiment' &&
            (e.data.output as Fields | undefined)?.nextAction === 'prepare-test' &&
            !!(e.data.output as Fields)?.experiment) ||
            (page === 'plan' &&
              e.data.task === 'journey-plan' &&
              ((e.data.output as Fields | undefined)?.nextAction === 'request-evidence' ||
                ((e.data.output as Fields | undefined)?.nextAction === 'prepare-plan' &&
                  !!((e.data.output as Fields)?.steps as Fields[] | undefined)?.length))))))
  );
  const goal = last(j, 'goal');
  const ctx: Context = {
    j,
    go,
    source,
    review,
    page,
    origin:
      step === 'fact:recovery'
        ? 'decision'
        : step === 'fact:incident'
          ? 'incident'
          : proofReturn || origin,
    proofTarget: page === 'proof' && step.startsWith('proof:') ? step.slice(6) : undefined,
    busy: mutation.isPending || !j.flags.drafts,
    save: (kind, data, after = 'home') => {
      if (!mutation.isPending && j.flags.drafts) mutation.mutate({ kind, data, after });
    },
  };
  const atRoot = page === 'home' || (!j.id && page === 'goal');
  const help = ['help', 'brief', 'responses'].includes(page);
  const work = ['plan', 'preview', 'approve', 'apply', 'proof'].includes(page);
  const secondary = ['assist', 'suggestion', 'history', 'entry', 'steps'].includes(page);
  const back =
    proofReturn ||
    (page === 'entry' ? 'history' : '') ||
    (step === 'fact:recovery'
      ? 'decision'
      : help && origin !== 'home' && !!names[origin.split(':')[0] || '']
        ? origin
        : 'home');
  const showHint =
    !help && !secondary && !j.closed && !['summary', 'findings'].includes(page) && j.flags.help;
  const hint = (
    <SupportHint {...ctx} page={step === 'fact:recovery' ? 'decision' : page} question={question} />
  );
  return (
    <FormMemory.Provider value={{ drafts: drafts.current, step, question: setQuestion }}>
      <Box sx={{ maxWidth: 1050, mx: 'auto', pb: 18, overflowWrap: 'anywhere' }}>
        <Stack direction="row" alignItems="center" gap={2} flexWrap="wrap" mb={3}>
          <Button
            startIcon={<ArrowBack />}
            component={Link}
            href={atRoot ? (product ? '/products/' + product : '/dashboard') : path(back)}
          >
            {atRoot
              ? product
                ? 'Product details'
                : 'Home'
              : back === 'home'
                ? 'Back to decision'
                : 'Back to ' + names[back.split(':')[0]!]}
          </Button>
          <Typography variant="subtitle1" fontWeight={600}>
            {j.name || 'Private idea'}
          </Typography>
        </Stack>
        <Box
          sx={{
            display: 'grid',
            gridTemplateColumns: {
              xs: 'minmax(0,1fr)',
              md: !showHint ? 'minmax(0,720px)' : 'minmax(0,1fr) 315px',
            },
            gap: 3,
            alignItems: 'start',
          }}
        >
          <Stack spacing={2.5} key={[step, ref, ownerNotes, j.version].join(':')} minWidth={0}>
            <Typography
              component="h1"
              variant="h2"
              sx={{ fontSize: { xs: '1.6rem', md: '2rem' }, fontWeight: 700, lineHeight: 1.2 }}
            >
              {ownerNotes && page === 'findings'
                ? ownerNotesLabel
                : page === 'home'
                  ? String(goal?.data.goal)
                  : page === 'goal' && !j.id && !product
                    ? 'Start with a question'
                    : names[page] || names[source?.kind || ''] || 'Your decision'}
            </Typography>
            {!j.flags.drafts && (
              <Alert severity="info">Saving is paused. You can still read past decisions.</Alert>
            )}
            {!ownerNotes &&
              review &&
              ['goal', 'findings', 'assist', 'suggestion', 'plan', 'preview', 'approve'].includes(
                page
              ) &&
              hasPlanningWindow(review) &&
              !inventoryOnlyForPlanning(review) && (
                <Alert severity="info">
                  Plan by {planningDeadline(review.expiresAt)}. Apply any work linked to this review
                  before it becomes read-only. Existing work will stay available.
                </Alert>
              )}
            {mutation.isPending && (
              <>
                <LinearProgress />
                <Typography role="status">
                  {mutation.variables.kind === 'assistance'
                    ? 'Preparing your recommendation'
                    : 'Saving changes'}
                </Typography>
              </>
            )}
            {mutation.error && (
              <Alert severity="error">
                Could not confirm this change. Check the details and reload before retrying.
                <Button
                  onClick={() => {
                    mutation.reset();
                    void query.refetch();
                  }}
                >
                  Reload
                </Button>
              </Alert>
            )}
            {ref && !ownerNotes && !review && !report.isLoading && (
              <Alert severity="info">
                The saved review is not available for planning. No new review was started.
              </Alert>
            )}
            {(['goal', 'findings'].includes(page) && report.isLoading) ||
            (ownerNotes && connections.isLoading) ? (
              <LinearProgress aria-label="Loading saved review" />
            ) : ownerNotes && (!j.flags.drafts || !ownerAreas.length) ? (
              <Alert severity="info">
                Owner notes need a completed review of the current public GitHub commit. No new
                review was started.
              </Alert>
            ) : j.closed &&
              ![
                'goal',
                'home',
                'steps',
                'history',
                'summary',
                'entry',
                'responses',
                'apply',
              ].includes(page) ? (
              <Alert
                severity="info"
                action={<Button onClick={() => go('goal')}>Set a new goal</Button>}
              >
                This decision is closed.
              </Alert>
            ) : page === 'summary' ? (
              <DecisionSummary {...ctx} />
            ) : page === 'trial' ? (
              <CustomerTrial {...ctx} />
            ) : page === 'findings' || (ownerNotes && page === 'goal') ? (
              <ReviewPlanning {...ctx} {...(ownerNotes && { ownerAreas })} />
            ) : page === 'home' || page === 'steps' ? (
              <Overview {...ctx} />
            ) : page === 'history' || page === 'entry' ? (
              <>
                <History {...ctx} />
                {source?.kind === 'apply' && (
                  <Button onClick={() => go('apply:' + source.version)}>View saved work</Button>
                )}
                {source?.kind === 'proof' && !j.closed && (
                  <Button onClick={() => go('proof:' + source.data.work + ':' + source.data.step)}>
                    Check the result
                  </Button>
                )}
              </>
            ) : source?.kind === 'assistance' &&
              (source.version !== j.version || j.optedOut || !j.flags.assistance) ? (
              <Alert severity="warning">This suggestion is no longer current.</Alert>
            ) : help ? (
              <Support {...ctx} question={question} selection={specialist} select={setSpecialist} />
            ) : work ? (
              <Work {...ctx} />
            ) : secondary ? (
              <Assist {...ctx} />
            ) : (
              <Validation {...ctx} />
            )}
            {showHint && <Box display={{ xs: 'block', md: 'none' }}>{hint}</Box>}
          </Stack>
          {showHint && <Box display={{ xs: 'none', md: 'block' }}>{hint}</Box>}
        </Box>
      </Box>
    </FormMemory.Provider>
  );
}
