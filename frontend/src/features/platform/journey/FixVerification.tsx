import CodeOutlined from '@mui/icons-material/CodeOutlined';
import RefreshOutlined from '@mui/icons-material/RefreshOutlined';
import {
  Alert,
  Button,
  Checkbox,
  FormControlLabel,
  LinearProgress,
  Stack,
  Typography,
} from '@mui/material';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState, type ReactNode } from 'react';

import { getJson, postJson } from '../api';
import {
  isCommit,
  planningDeadline,
  repositoriesPath,
  areaLabel,
  reviewCapacity,
  reviewPath,
  reviewProgress,
  type FixComparison,
  type RepositoryConnection,
  type ReviewOptions,
  type ReviewReport,
  type ReviewRepositories,
  type ReviewRepository,
  type ReviewSelection,
} from '../review/reviewModel';
import SourceReviewForm from '../review/SourceReviewForm';
import useReviewOptions from '../review/useReviewOptions';

import type { Context } from './journey';
import type { Task } from './WorkProof';

type Actions = Pick<Context, 'busy' | 'save'>;
type Check = Actions & {
  productId: string;
  issue: NonNullable<Task['fix']>;
  reviews: Task['reviews'];
};

export function FixVerification({ task, busy, save }: Actions & { task: Task }) {
  const [open, setOpen] = useState(false);
  const { fix, product, reviews } = task;
  if (!fix || !product) return null;
  return (
    <Stack spacing={1.5} sx={{ minWidth: 0, overflowWrap: 'anywhere' }}>
      <Button
        variant="outlined"
        startIcon={<CodeOutlined />}
        sx={{ alignSelf: 'flex-start' }}
        aria-expanded={open}
        disabled={busy}
        onClick={() => setOpen(!open)}
      >
        {open ? 'Close fix check' : 'Check fix with Codex'}
      </Button>
      {open && (
        <>
          <Stack spacing={0.5}>
            <Typography fontWeight={600}>{fix.title}</Typography>
            <Typography>Original issue: {fix.text}</Typography>
            <Typography variant="body2">
              {areaLabel(fix.topic)} · {fix.path}:{fix.line}
            </Typography>
            <Typography variant="body2">Agreed proof: {fix.proof}</Typography>
            <Typography variant="body2">{fix.repository} · Pinned baseline: {fix.baseline}</Typography>
            <Typography variant="body2" color="text.secondary">
              Source only. The task, issue and agreed proof are shared with Codex and LoomAI for
              comparison against the new commit. This does not confirm runtime behavior or deployment.
            </Typography>
          </Stack>
          <Connection
            key={JSON.stringify([product, fix])}
            productId={product}
            issue={fix}
            reviews={reviews}
            busy={busy}
            save={save}
          />
        </>
      )}
    </Stack>
  );
}

function publicPin(repo: ReviewRepository, name: string) {
  return repo.provider === 'GITHUB' && repo.privateRepositoryId == null && repo.name === name &&
    !!repo.id && !!repo.branch && isCommit(repo.revision);
}

function Connection(props: Check) {
  const { productId, issue, busy } = props;
  const client = useQueryClient();
  const key = ['review-repositories', productId];
  const listing = useQuery({
    queryKey: key,
    queryFn: () => getJson<ReviewRepositories>(repositoriesPath + '?' + new URLSearchParams({ productId })),
    retry: false,
    gcTime: 0,
    refetchOnWindowFocus: false,
  });
  const [changePin, setChangePin] = useState(false);
  const matches = listing.data?.repositories.filter(
    r => r.name.toLowerCase() === issue.repository.toLowerCase()
  ) ?? [];
  const repo = matches[0];
  const connect = useMutation({
    retry: false,
    mutationFn: async () => {
      const pin = await postJson<ReviewRepository, RepositoryConnection>(repositoriesPath, {
        productId,
        url: 'https://github.com/' + issue.repository,
        ...(repo && { branch: repo.branch }),
        authorized: true,
      });
      if (!publicPin(pin, issue.repository) || (repo && pin.branch !== repo.branch))
        throw new Error('Unconfirmed repository');
      return pin;
    },
    onSuccess: pin => {
      client.setQueryData<ReviewRepositories>(key, current => current && ({
        ...current,
        repositories: [pin, ...current.repositories.filter(r => r.name !== pin.name)],
      }));
      void client.invalidateQueries({ queryKey: ['review-options', productId] });
      void client.invalidateQueries({ queryKey: ['journey'] });
    },
    onSettled: () => setChangePin(false),
  });
  if (listing.isLoading) return <LinearProgress aria-label="Loading GitHub connection" />;
  if (listing.isError || connect.isError)
    return (
      <Alert severity="warning" action={
        <Button onClick={() => { connect.reset(); void listing.refetch(); }}>Reload connection</Button>
      }>
        Could not confirm the public connection. Check the saved commit before continuing.
      </Alert>
    );
  if (!listing.data?.enabled || matches.length > 1 || (repo && !publicPin(repo, issue.repository)))
    return <Alert severity="info">A matching public GitHub connection is required.</Alert>;

  const pending = busy || listing.isFetching || connect.isPending;
  const current = repo?.revision === issue.baseline;
  const newer = (
    <Button
      sx={{ alignSelf: 'flex-start' }}
      startIcon={<RefreshOutlined />}
      disabled={pending}
      onClick={() => setChangePin(true)}
    >
      Use a newer commit
    </Button>
  );
  return (
    <>
      {repo && (
        <Typography variant="body2">
          Public GitHub · {repo.branch} · Pinned commit: {repo.revision}
        </Typography>
      )}
      {current && (
        <Typography variant="body2">The commit still matches the baseline. A different commit is required.</Typography>
      )}
      {listing.isFetching ? <LinearProgress aria-label="Reading connection" /> :
        repo && !current && !changePin ? (
        <Checkout key={repo.id + ':' + repo.revision} {...props} repo={repo} newer={newer} />
      ) : (
        <ConfirmPin
          key={repo?.id ?? 'new'}
          repository={issue.repository}
          branch={repo?.branch}
          pending={pending}
          connect={() => connect.mutate()}
        />
      )}
      {changePin && <Button disabled={pending} onClick={() => setChangePin(false)}>Cancel</Button>}
    </>
  );
}

function ConfirmPin({ repository, branch, pending, connect }: {
  repository: string;
  branch: string | undefined;
  pending: boolean;
  connect: () => void;
}) {
  const [confirm, setConfirm] = useState(false);
  return (
    <Stack spacing={1} alignItems="flex-start">
      <Alert severity="warning">
        {branch
          ? 'Refreshing pins the latest commit on ' + branch + '. Previous review details may no longer be available.'
          : 'Connecting pins the latest commit on the public default branch.'}
        {' '}This does not start a review.
      </Alert>
      <FormControlLabel
        label={'I have permission to ' + (branch ? 'refresh ' : 'connect ') + repository + ' as a public repository.'}
        control={<Checkbox disabled={pending} checked={confirm} onChange={(_, checked) => setConfirm(checked)} />}
      />
      <Button
        startIcon={<RefreshOutlined />}
        disabled={!confirm || pending}
        onClick={() => { setConfirm(false); connect(); }}
      >
        {branch ? 'Refresh GitHub commit' : 'Connect public GitHub repository'}
      </Button>
    </Stack>
  );
}

type CheckoutProps = Check & { repo: ReviewRepository; newer: ReactNode };

function Checkout(props: CheckoutProps) {
  const { productId, repo } = props;
  const options = useReviewOptions(productId, true, repo);
  if (options.isLoading) return <LinearProgress aria-label="Loading checkout options" />;
  const { source } = options.data ?? {};
  // The connection ID selects options. Only the evidence ID from those options identifies the checkout.
  if (!options.data || options.isError || !source?.repositoryId ||
    (source.provider != null && source.provider !== 'GITHUB') ||
    source.repository !== repo.name || source.revision !== repo.revision)
    return (
      <Alert severity="warning" action={<Button onClick={() => options.refetch()}>Reload options</Button>}>
        Could not confirm review options for this commit.
      </Alert>
    );
  return (
    <Review
      {...props}
      options={options.data}
      evidenceId={source.repositoryId}
      refreshing={options.isFetching}
      reload={() => void options.refetch()}
    />
  );
}

function matchesReport(
  report: ReviewReport,
  ref: string,
  product: string,
  evidenceId: string,
  expected: FixComparison
) {
  const actual = report.verification;
  return report.productId === product && report.ref === ref && !report.archived &&
    Number.isSafeInteger(report.expiresAt) && report.expiresAt > Date.now() &&
    report.source?.repositoryId === evidenceId && report.source.repository === expected.repository &&
    (report.source.provider == null || report.source.provider === 'GITHUB') &&
    report.source.revision === expected.target && report.evidenceIds.length === 1 &&
    report.evidenceIds[0] === evidenceId && report.reviewAreas?.length === 1 &&
    report.reviewAreas[0] === expected.topic && actual &&
    Object.entries(expected).every(([key, value]) => actual[key as keyof FixComparison] === value);
}

function Review({
  productId, repo, issue, reviews, busy, save, options, evidenceId, refreshing, reload, newer,
}: CheckoutProps & {
  options: ReviewOptions;
  evidenceId: string;
  refreshing: boolean;
  reload: () => void;
}) {
  const client = useQueryClient();
  const { originalReview, ...original } = issue;
  const { journey, work, step, note } = original;
  const migrated = `SK_LIB_${original.topic}` as const;
  const topic = !original.topic.startsWith('SK_') && options.availableAreas?.includes(migrated)
    ? migrated : original.topic;
  const expected = { ...original, topic, target: repo.revision };
  const start = useMutation({
    retry: false,
    mutationFn: async (selection: ReviewSelection) => {
      const report = await postJson<ReviewReport, ReviewSelection & { productId: string }>(reviewPath, {
        ...selection, productId, verification: { journey, work, step, note },
      });
      if (!report.ref || report.productId !== productId) throw new Error('Unconfirmed start');
      return report.ref;
    },
    onSettled: ref => void client.invalidateQueries({
      queryKey: ['review-options', productId],
      refetchType: ref ? 'none' : 'active',
    }),
  });
  const accepted = (ref: string) => reviews.some(e => e.data.review === ref);
  const refs = start.data ? [start.data] : options.recent
    .filter(item => item.ref !== originalReview && !item.archived && item.expiresAt > Date.now() && !accepted(item.ref) &&
      (!item.mode || item.mode === 'SOURCE') && item.reviewAreas?.length === 1 &&
      item.reviewAreas[0] === topic)
    .map(item => item.ref);
  const key = ['fix-check', productId, journey, work, step, note, repo.revision, evidenceId, start.data, refs];
  const read = useQuery({
    queryKey: key,
    enabled: !!refs.length && !start.isPending,
    retry: false,
    gcTime: 0,
    refetchOnWindowFocus: false,
    refetchInterval: query => {
      const report = query.state.data;
      if (!report?.started || report.outcome || query.state.error || report.expiresAt <= Date.now())
        return false;
      return report.offline ? 15000 : 5000;
    },
    queryFn: async () => {
      // Recent rows only identify the topic. Read the full binding once, then poll only that ref.
      const known = start.data ?? client.getQueryData<ReviewReport>(key)?.ref;
      for (const ref of known ? [known] : refs) {
        try {
          const report = await getJson<ReviewReport>(reviewPath + '/' + encodeURIComponent(ref));
          if (matchesReport(report, ref, productId, evidenceId, expected)) return report;
        } catch (error) {
          // A superseded checkout can still appear in recent history.
          const status = (error as { response?: { status?: number } }).response?.status;
          if (known || (status !== 403 && status !== 404)) throw error;
        }
      }
      if (known) throw new Error('Unconfirmed review');
      return null;
    },
  });

  if (start.isPending || read.isLoading)
    return <LinearProgress aria-label={start.isPending ? 'Starting fix check' : 'Reading fix check'} />;
  if (read.isError)
    return (
      <Alert severity="warning" action={<Button onClick={() => read.refetch()}>Read again</Button>}>
        Cannot confirm the check for this task and commit. It may have expired.
      </Alert>
    );
  if (read.data)
    return (
      <>
        <Result
          key={read.data.ref}
          report={read.data}
          busy={busy || read.isFetching || refreshing || accepted(read.data.ref)}
          save={save}
          reload={() => void read.refetch()}
        />
        {read.data.outcome && newer}
      </>
    );
  const stale = (start.error as { response?: { status?: number } } | null)?.response?.status === 412;
  if (start.isError && !stale)
    return (
      <Alert severity="warning" action={
        <Button disabled={refreshing} onClick={reload}>Check recent reviews</Button>
      }>
        Start not confirmed. No request was repeated.
      </Alert>
    );
  const { availableAreas, maxAreas } = reviewCapacity(options);
  if (!(options.sourceAvailable ?? options.available) || !options.codexSnapshot ||
    !maxAreas || !availableAreas.includes(topic))
    return (
      <>
        <Alert severity="info" action={<Button disabled={refreshing} onClick={reload}>Reload options</Button>}>
          {options.admissionNote || areaLabel(topic) + ' is unavailable for this commit.'}
        </Alert>
        {newer}
      </>
    );
  return (
    <>
      {newer}
      {stale && <Alert severity="warning">Check the updated reservation and approve it again.</Alert>}
      {options.admissionNote && <Alert severity="info">{options.admissionNote}</Alert>}
      <SourceReviewForm
        options={{ ...options, availableAreas: [topic], maxAreas: 1 }}
        recheckTopic={topic}
        showSource={false}
        starting={false}
        refreshing={refreshing || busy}
        onStart={selection => start.mutate(selection)}
      />
    </>
  );
}

const outcomes = {
  supported: 'Fix supported by source',
  'still-open': 'Still open',
  inconclusive: 'Inconclusive',
};

function Result({ report, busy, save, reload }: Actions & { report: ReviewReport; reload: () => void }) {
  const { expiresAt, sourceUpdates, verification, outcome } = report;
  const [expired, setExpired] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => setExpired(true), expiresAt - Date.now());
    return () => window.clearTimeout(timer);
  }, [expiresAt]);
  if (expired || Date.now() >= expiresAt || !verification)
    return <Alert severity="warning">This check expired. No proof was recorded here.</Alert>;

  const { work, step, target, topic } = verification;
  const progress = reviewProgress(report);
  const { final, proposals } = progress;
  const turn = sourceUpdates?.[1];
  const evidence = turn?.verification;
  const attributed = sourceUpdates?.length === 2 && sourceUpdates[0]?.topic === 'OVERVIEW' &&
    (sourceUpdates[0].revision == null || sourceUpdates[0].revision === target) &&
    turn?.topic === topic && turn.revision === target && turn.findings?.length === 0 &&
    evidence && Object.hasOwn(outcomes, evidence.outcome) &&
    Number.isSafeInteger(evidence.line) && evidence.line > 0 &&
    typeof evidence.path === 'string' && evidence.path.trim() &&
    typeof evidence.reason === 'string' && evidence.reason.trim();
  const complete = attributed && report.started && !report.awaitingFinal && !report.offline &&
    report.jobState === 'completed' && outcome === 'completed' && final?.status === 'completed';
  return (
    <Stack spacing={1} alignItems="flex-start">
      <Typography role="status" fontWeight={600}>{progress.title}</Typography>
      <Typography variant="body2">Available until {planningDeadline(expiresAt)}</Typography>
      {attributed && evidence && (
        <>
          <Typography fontWeight={600}>Codex: {outcomes[evidence.outcome]}</Typography>
          <Typography>{evidence.path}:{evidence.line} · {evidence.reason}</Typography>
        </>
      )}
      {(final || proposals.length > 0) && (
        <>
          <Typography fontWeight={600}>LoomAI manager assessment</Typography>
          {final && <Typography>{final.summary || 'No summary returned.'}</Typography>}
          {!!final?.gaps?.length && <Alert severity="warning">Not covered: {final.gaps.join('; ')}</Alert>}
          {proposals.map(p => (
            <Typography key={p.proposalId} variant="body2">{p.status}: {p.summary}</Typography>
          ))}
        </>
      )}
      {!outcome ? (
        <>
          {progress.step.description && <Typography>{progress.step.description}</Typography>}
          <Button startIcon={<RefreshOutlined />} disabled={busy} onClick={reload}>Check for updates</Button>
        </>
      ) : complete ? (
        <Stack spacing={1} alignItems="flex-start">
          {evidence.outcome !== 'supported' && (
            <Typography variant="body2">Saving this result keeps the task open.</Typography>
          )}
          <Button
            variant="contained"
            disabled={busy}
            onClick={() => {
              if (Date.now() >= expiresAt) setExpired(true);
              else save('proof', { work, step, review: report.ref, accept: true }, 'proof:' + work + ':' + step);
            }}
          >
            Accept verification
          </Button>
        </Stack>
      ) : (
        <Alert severity="warning">No complete verification for this commit. The task is unchanged.</Alert>
      )}
    </Stack>
  );
}
