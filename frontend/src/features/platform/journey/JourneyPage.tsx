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
import { findItem, route as aiRoute, savedItems, title, type Saved } from '../opportunities/model';
import {
  hasPlanningWindow,
  planningDeadline,
  repositoriesPath,
  reviewPath,
  type ReviewReport,
  type ReviewRepositories,
  isInventory,
} from '../review/reviewModel';
import { inventoryOnlyForPlanning } from '../review/sourceFindings';
import IdeaServices from '../services/Idea';
import { briefKey, serviceUrl } from '../services/model';
import { findingReturn, open, noteReturn, reviewsFor } from '../technical/reviews';
import { useProductRisks } from '../technical/useProductRisks';
import type { ServiceModule } from '../types';

import Assist from './Assist';
import BusinessAssessment from './BusinessAssessment';
import { FormMemory } from './Controls';
import {
  last,
  names,
  ownerNoteAreas,
  ownerNotesLabel,
  pathFor,
  apiFor,
  roles,
  type Context,
  type Entry,
  type Fields,
  type Journey,
} from './journey';
import { DecisionSummary } from './Outcomes';
import { Overview, History } from './Overview';
import { ReviewPlanning } from './ReviewPlanning';
import { Support, SupportHint } from './Support';
import { Validation } from './Validation';
import { Work } from './Work';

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
  const currentStep = useRef(step);
  currentStep.current = step;
  const ref = journalOnly(step) ? '' : search?.get('review') || '';
  const ownerNotes = ['findings', 'goal'].includes(step) && search?.get('basis') === 'owner';
  const origin = search?.get('from') || 'home';
  const noteId = product && origin === 'note' ? search?.get('note') : '';
  const backParams = new URLSearchParams(search?.get('back') || '');
  const returnTo = noteId ? noteReturn(reviewsFor(product), noteId, backParams) : '';
  const isTopic = (value: string) => value === 'demand' || value === 'alternative';
  const services = origin === 'services' && !!product;
  const ideaServices = !product && step === 'services';
  const briefRef = services ? search?.get('briefRef') : null;
  const customGoal = briefRef
    ? client.getQueryData<string>(briefKey(owner, product, briefRef))
    : undefined;
  const technicalFinding = origin === 'technical' && product ? search?.get('finding') : null;
  const technicalHref =
    technicalFinding && search ? findingReturn(product, technicalFinding, search) : '';
  const risks = useProductRisks(technicalFinding && step === 'help' ? product : undefined);
  const issue = !risks.isError && risks.data?.find(r => r.id === technicalFinding && open(r));
  const serviceId = services || technicalFinding ? search?.get('serviceId') : '';
  const catalog = useQuery({
    queryKey: ['catalog-modules'],
    queryFn: () => getJson<ServiceModule[]>('/catalog/modules'),
    enabled: !!serviceId,
  });
  const service = catalog.data?.find(m => m.id === serviceId && m.active && m.visible);
  const fromOpportunity = origin === 'opportunity' && !!product;
  const opportunity = fromOpportunity ? search?.get('opportunity') || '' : '';
  const drafts = useRef(new Map<string, Fields>());
  const [question, setQuestion] = useState(() => {
    if (!fromOpportunity) return '';
    const context = client.getQueryData<Saved>(['product-ai-opportunities', product]);
    const idea = context && findItem(savedItems(context), opportunity);
    return idea
      ? 'Would AI help with this task, or is there a simpler option? ' + title(idea)
      : 'What could we simplify before investing in AI?';
  });
  const requestedRole = search?.get('specialist') || '';
  const [specialist, setSpecialist] = useState({
    role: fromOpportunity
      ? 'Business analyst'
      : technicalFinding || noteId
        ? requestedRole === 'security'
          ? 'Security engineer'
          : roles.includes(requestedRole)
            ? requestedRole
            : 'Software engineer'
        : '',
    style: '',
    selected: '',
  });
  const key = ['journey', owner, product];
  const query = useQuery({
    queryKey: key,
    queryFn: () => getJson<Journey>(apiFor(product)),
    refetchInterval: q => (q.state.data?.activity?.[0]?.status === 'pending' ? 2500 : false),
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
  const note = noteId
    ? j?.entries.findLast(e => e.kind === 'finding' && e.data.identity === noteId)
    : undefined;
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
    if (!expiresAt || expiresAt <= Date.now() || !report.data?.reviewAreas?.some(isInventory))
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
    if (
      !product &&
      (to === 'services' || origin === 'services' || step === 'services') &&
      search?.get('topic')
    )
      p.set('topic', search.get('topic')!);
    if (to !== 'home') p.set('step', to);
    if (
      product &&
      ['dashboard', 'product','plan'].includes(origin) &&
      (to.startsWith('proof') || to.startsWith('fact:proof') || to==='decision' || to==='fact:recovery')
    )
      p.set('from', origin);
    if (product && (page === 'decision' || search?.get('via') === 'decision') &&
        (to.startsWith('proof:') || to.startsWith('fact:proof:'))) p.set('via', 'decision');
    const topic = isTopic(step) ? step : isTopic(origin) ? origin : '';
    if (topic && ['entry', 'fact', 'assist', 'suggestion'].includes(to.split(':')[0] || ''))
      p.set('from', topic);
    if (['help', 'brief', 'responses'].includes(to)) {
      const from = ['help', 'brief', 'responses'].includes(step) ? origin : topic || step;
      if (opportunity) p.set('opportunity', opportunity);
      if (services)
        for (const key of [
          'serviceId',
          'source',
          'search',
          'category',
          'listPage',
          'recipient',
          'revision',
          'briefRef',
          'opportunity',
          'risk',
          'show',
          'riskPage',
          'returnTo',
          'fromRun',
          'directory',
          'family',
          'page',
        ]) {
          if (
            to === 'help' &&
            step === 'responses' &&
            ['recipient', 'revision', 'briefRef'].includes(key)
          )
            continue;
          const val = search?.get(key);
          if (val) p.set(key, val);
        }
      if (technicalFinding) {
        p.set('finding', technicalFinding);
        for (const key of ['specialist', 'serviceId', 'returnTo', 'fromRun', 'riskPage', 'show']) {
          const value = search?.get(key);
          if (value) p.set(key, value);
        }
      }
      if (from !== 'home') p.set('from', from);
    }
    if (ref && !journalOnly(to) && (!ownerNotes || ['findings', 'goal'].includes(to))) {
      p.set('review', ref);
      if (ownerNotes) p.set('basis', 'owner');
    }
    if (noteId && !['home', 'steps', 'history'].includes(to)) {
      p.set('from', 'note');
      p.set('note', noteId);
      p.set('back', backParams.toString());
      if (requestedRole) p.set('specialist', requestedRole);
    }
    const params = p.toString();
    return pathFor(product) + (params ? '?' + params : '');
  };
  const go = (to: string) => {
    if (to === 'technical' && technicalHref) {
      router.push(technicalHref);
      return;
    }
    if (to === 'services' && product && !services) {
      router.push(serviceUrl(product));
      return;
    }
    if (services && to === 'services') {
      router.push(serviceId ? serviceUrl(product, 'detail', { serviceId }) : serviceUrl(product));
      return;
    }
    if (fromOpportunity && to === 'opportunity') {
      router.push(aiRoute(product, 'help', opportunity));
      return;
    }
    if (to === 'product' && !product) {
      router.push('/products/new?from=idea');
      return;
    }
    if (to === 'help' && step !== 'brief') setSpecialist({ role: '', style: '', selected: '' });
    router.push(path(to));
  };
  const mutation = useMutation({
    retry: false,
    mutationFn: async ({ kind, data }: { kind: string; data: Fields; after: string }) => {
      const scoped =
        kind === 'fact' && (data.topic === 'recovery' || data.topic === 'delivery') && j?.releaseScope
          ? { ...data, code: j.releaseScope.code }
          : data;
      const body = { command: crypto.randomUUID(), version: j?.version ?? 0, kind, data: scoped };
      const url = j?.id
        ? '/journeys/' + j.id + (kind === 'assistance' ? '/assist' : '')
        : apiFor(product);
      try {
        const response = (
          await apiClient.post<Entry | { entry: Entry } | Fields>(url, body, { timeout: 145000 })
        ).data;
        if (kind !== 'assistance')
          return ('entry' in response ? response.entry : response) as Entry;
        // The task endpoint returns a status, not a journal entry. Only open this command's receipt.
        const current = await getJson<Journey>(apiFor(product));
        const saved = current.entries.find(
          e => e.command === body.command && e.kind === kind && e.version === body.version + 1
        );
        if (!j || current.id !== j.id || current.product !== j.product || !saved)
          throw Error('No matching recommendation');
        return saved;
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
      if (kind === 'assistance') {
        if (currentStep.current !== step) return;
        const latest = client.getQueryData<Journey>(key);
        if (
          latest?.version !== entry.version ||
          last(latest, 'assistance')?.command !== entry.command
        )
          return;
      }
      if (kind === 'product') {
        await client.invalidateQueries({ queryKey: ['products'] });
        router.replace('/products/' + encodeURIComponent(String(entry.data.product)));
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
  // Old bookmarks still lead to the owner's saved records, never to a retired form.
  const retired = ['experiment', 'start', 'result', 'trial', 'costs', 'calculated'].includes(
    requested || ''
  );
  const page =
    !j.id && requested !== 'help' && requested !== 'responses'
      ? 'goal'
      : retired
        ? 'history'
        : requested || 'home';
  const source = j.entries.find(
    e =>
      e.version === Number(version) &&
      (page === 'entry' ||
        e.kind === page ||
        (e.kind === 'assistance' &&
          !e.data.needsReview &&
          e.data.status === 'draft' &&
          page === 'plan' &&
          e.data.task === 'journey-plan' &&
          ((e.data.output as Fields | undefined)?.nextAction === 'request-evidence' ||
            ((e.data.output as Fields | undefined)?.nextAction === 'prepare-plan' &&
              !!((e.data.output as Fields)?.steps as Fields[] | undefined)?.length))))
  );
  const goal = last(j, 'goal');
  const ctx: Context = {
    note,
    destination: noteId ? search?.get('destination') || '' : undefined,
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
          : page === 'fact' &&
              ['alternative', 'demand', 'operations', 'delivery'].includes(version || '')
            ? version
            : proofReturn ||
              (['find-help', 'replies', 'dashboard'].includes(origin) ? 'home' : origin),
    proofTarget: page === 'proof' && step.startsWith('proof:') ? step.slice(6) : undefined,
    busy: mutation.isPending || !j.flags.drafts,
    save: (kind, data, after = 'home') => {
      if (kind === 'fact' && data.topic === origin && isTopic(origin)) after = origin;
      if (!mutation.isPending && j.flags.drafts) mutation.mutate({ kind, data, after });
    },
  };
  const atRoot = page === 'home' || (!j.id && page === 'goal');
  const help = ['help', 'brief', 'responses'].includes(page);
  const work = ['plan', 'preview', 'approve', 'apply', 'proof'].includes(page);
  const secondary = ['assist', 'suggestion', 'history', 'entry', 'steps'].includes(page);
  const back =
    proofReturn ||
    (isTopic(origin) && ['entry', 'fact', 'assist', 'suggestion'].includes(page) ? origin : '') ||
    (page === 'entry' ? 'history' : '') ||
    (step === 'fact:recovery'
      ? 'decision'
      : help && origin !== 'home' && !!names[origin.split(':')[0] || '']
        ? origin
        : 'home');
  const homeReturn =
    returnTo && !proofReturn
      ? { href: returnTo, label: 'Back to finding' }
      : product && page==='proof' && search?.get('via')==='decision'
        ? {href:path('decision'),label:'Launch decision'}
      : product && origin==='plan' && ['decision','proof','suggestion'].includes(page)
        ? { href:reviewsFor(product).plan,label:'Action plan' }
      : product && origin==='product' && page==='decision'
        ? {href:reviewsFor(product).product,label:'Product Details'}
      : page === 'proof' && ['dashboard', 'product'].includes(origin) && product
        ? origin === 'dashboard'
          ? { href: '/dashboard', label: 'Back to Home' }
          : { href: '/products/' + product, label: 'Product details' }
        : help && services
          ? {
              href:
                page === 'responses'
                  ? serviceUrl(product, 'quotes')
                  : serviceUrl(
                      product,
                      'team',
                      Object.fromEntries(
                        [
                          'serviceId',
                          'source',
                          'search',
                          'category',
                          'listPage',
                          'opportunity',
                          'risk',
                          'show',
                          'riskPage',
                          'returnTo',
                          'fromRun',
                          'directory',
                          'family',
                          'page',
                        ]
                          .map(k => [k, search?.get(k) || ''])
                          .filter(([, v]) => v)
                      )
                    ),
              label:
                page === 'responses'
                  ? 'Back to requests & quotes'
                  : 'Back to specialists and teams',
            }
          : help && fromOpportunity
            ? { href: aiRoute(product, 'help', opportunity), label: 'Back to expert help' }
            : help && technicalFinding
              ? {
                  href:
                    technicalHref +
                    '&task=help' +
                    (serviceId ? '&serviceId=' + encodeURIComponent(serviceId) : ''),
                  label: 'Back to expert help',
                }
              : help && origin === 'dashboard'
                ? { href: '/dashboard', label: 'Back to Home' }
                : help && origin === 'replies'
                  ? { href: '/dashboard?focus=replies', label: 'Back to replies' }
                  : help && origin === 'find-help'
                    ? { href: '/dashboard?focus=help', label: 'Back to Find help' }
                    : null;
  const showHint =
    !noteId &&
    !help &&
    !ideaServices &&
    !secondary &&
    !j.closed &&
    !['summary', 'findings'].includes(page) &&
    j.flags.help;
  const hint = (
    <SupportHint {...ctx} page={step === 'fact:recovery' ? 'decision' : page} question={question} />
  );
  return (
    <FormMemory.Provider value={{ drafts: drafts.current, step, question: setQuestion }}>
      <Box
        sx={{
          maxWidth: 1050,
          mx: 'auto',
          pb: 18,
          overflowWrap: 'anywhere',
          '& .MuiButton-root': { whiteSpace: 'normal', overflowWrap: 'anywhere' },
          ...(help || ideaServices || noteId
            ? {
                bgcolor: 'background.paper',
                p: { xs: 2, md: 3 },
                mb: 16,
                border: 1,
                borderColor: 'divider',
                borderRadius: 1,
                '& button,& input,& textarea': { scrollMarginBottom: 115 },
              }
            : {}),
        }}
      >
        <Stack direction="row" alignItems="center" gap={2} flexWrap="wrap" mb={3}>
          <Button
            startIcon={<ArrowBack />}
            component={Link}
            href={
              homeReturn
                ? homeReturn.href
                : atRoot
                  ? product
                    ? '/products/' + product
                    : '/dashboard'
                  : path(back)
            }
          >
            {homeReturn
              ? homeReturn.label
              : atRoot
                ? product
                  ? 'Product details'
                  : 'Home'
                : back === 'home'
                  ? 'Back to review'
                  : 'Back to ' + names[back.split(':')[0]!]}
          </Button>
          <Typography variant="subtitle1" fontWeight={600} display={services ? 'none' : 'block'}>
            {j.name || 'Private idea'}
          </Typography>
        </Stack>
        <Box
          sx={{
            display: 'grid',
            gridTemplateColumns: {
              xs: 'minmax(0,1fr)',
              md:
                help || ideaServices
                  ? 'minmax(0,1fr)'
                  : !showHint
                    ? 'minmax(0,720px)'
                    : 'minmax(0,1fr) 315px',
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
              {noteId && page === 'assist'
                ? 'Ask LoomAI'
                : noteId && page === 'proof'
                  ? 'Verify the fix'
                  : noteId && page === 'plan'
                    ? 'Plan the fix'
                    : services && page === 'help'
                      ? 'Request a consultation'
                      : ownerNotes && page === 'findings'
                        ? ownerNotesLabel
                        : page === 'home'
                          ? String(goal?.data.goal || 'Your review')
                          : page === 'fact' && step === 'fact:alternative'
                            ? 'Compare alternatives'
                            : page === 'fact' && step === 'fact:demand'
                              ? 'Customers and market fit'
                              : page === 'goal' && !review
                                ? product
                                  ? 'Ask a business question'
                                  : 'Explore your idea'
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
            {!mutation.isPending && j.activity?.[0]?.status === 'pending' && (
              <Alert role="status" severity="info">
                Preparing your recommendation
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
            ) : isTopic(page) ? (
              <BusinessAssessment {...ctx} />
            ) : page === 'summary' ? (
              <DecisionSummary {...ctx} />
            ) : page === 'findings' || (ownerNotes && page === 'goal') ? (
              <ReviewPlanning {...ctx} {...(ownerNotes && { ownerAreas })} />
            ) : ideaServices && page === 'services' ? (
              <IdeaServices
                j={j}
                go={go}
                ask={role => {
                  setSpecialist({ role, style: '', selected: '' });
                  router.push(path('help'));
                }}
              />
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
            ) : technicalFinding && page === 'help' && (risks.isLoading || catalog.isLoading) ? (
              <LinearProgress aria-label="Loading finding" />
            ) : technicalFinding && page === 'help' && !issue ? (
              <Alert
                severity="warning"
                action={<Button onClick={() => go('technical')}>Open finding</Button>}
              >
                {risks.isError
                  ? 'Could not load this finding.'
                  : 'This finding is no longer open for this product.'}
              </Alert>
            ) : help ? (
              <Support
                {...ctx}
                {...(issue
                  ? { findingTitle: issue.title }
                  : note
                    ? { findingTitle: String(note.data.text) }
                    : {})}
                question={
                  noteId
                    ? 'Can you assess this issue, suggest a fix and explain how to verify it?'
                    : technicalFinding
                      ? service
                        ? 'Can you help with ' +
                          service.name +
                          ' and explain how to verify the fix?'
                        : 'Can you review a technical finding and suggest how to verify the fix?'
                      : customGoal ||
                        (service ? 'Can you help with ' + service.name + '?' : question)
                }
                selection={specialist}
                select={setSpecialist}
                requestedOffer={services ? search?.get('recipient') || '' : ''}
                revision={search?.get('revision') || ''}
                replyId={search?.get('reply') || ''}
              />
            ) : work ? (
              <Work {...ctx} />
            ) : secondary ? (
              <Assist key={[step, origin, j.version].join(':')} {...ctx} />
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
