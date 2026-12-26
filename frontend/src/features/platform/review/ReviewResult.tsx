'use client';

import KeyboardBackspaceOutlined from '@mui/icons-material/KeyboardBackspaceOutlined';
import RefreshOutlined from '@mui/icons-material/RefreshOutlined';
import {
  Alert,
  Box,
  Button,
  Divider,
  LinearProgress,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import { skipToken, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useEffect, useState } from 'react';

import { deleteJson, getJson, postJson } from '../api';
import { ownerNoteAreas } from '../journey/journey';
import JourneyEntry from '../journey/JourneyEntry';
import { Surface } from '../PlatformComponents';
import { reviewsFor } from '../technical/reviews';

import EvidencePriorities from './EvidencePriorities';
import {
  dateLabel,
  hasPlanningWindow,
  improvementLabels,
  isStudioArea,
  planningDeadline,
  reviewPath,
  reviewProgress,
  type EvidenceChoice,
  type RelatedFindings,
  type ReviewReport,
  type ReviewRepositories,
} from './reviewModel';
import ReviewSequence from './ReviewSequence';
import { groupSourceFindings, hasInventory, inventoryOnlyForPlanning } from './sourceFindings';
import SourceObservations, { ImprovementSteps } from './SourceObservations';

type Control = {
  action: 'input' | 'cancel' | 'recover' | 'revoke';
  body: object;
};

export default function ReviewResult({
  productId,
  reviewRef,
  archived,
  choices,
  onBack,
  backLabel,
  related,
}: {
  productId: string;
  reviewRef: string;
  archived: boolean;
  choices: EvidenceChoice[];
  related?: RelatedFindings | undefined;
  onBack: () => void;
  backLabel?: string | undefined;
}) {
  const client = useQueryClient();
  const key = ['owner-review', productId, reviewRef];
  const path = reviewPath + '/' + encodeURIComponent(reviewRef);
  const control = useMutation({
    onMutate: () => client.cancelQueries({ queryKey: key }),
    mutationFn: async ({ action, body }: Control) => {
      if (action === 'revoke') {
        await deleteJson('/scanner/review-grants/' + encodeURIComponent(reviewRef));
        return null;
      }
      return postJson<ReviewReport, object>(path + '/' + action, body);
    },
    onSuccess: data => {
      if (data) client.setQueryData(key, data);
      else onBack();
    },
    onError: () => client.invalidateQueries({ queryKey: key }),
    retry: false,
  });
  const report = useQuery({
    queryKey: key,
    queryFn: () => getJson<ReviewReport>(path),
    enabled: !control.isPending,
    staleTime: 1000,
    refetchOnWindowFocus: query => !archived && !query.state.data?.archived,
    refetchOnReconnect: query => !archived && !query.state.data?.archived,
    refetchInterval: query => {
      const { data } = query.state;
      if (
        archived ||
        data?.archived ||
        !data?.started ||
        (data.outcome && !data.stopUnconfirmed) ||
        query.state.error ||
        Date.now() >= data.expiresAt
      )
        return false;
      return data.offline || data.stopUnconfirmed ? 15000 : 5000;
    },
    retry: false,
    gcTime: 0,
  });
  const review = report.data;
  const [expiredAt, setExpiredAt] = useState<number>();
  const expiresAt = review?.archived ? undefined : review?.expiresAt;
  useEffect(() => {
    if (expiresAt == null || Date.now() >= expiresAt) return;
    const timer = window.setTimeout(() => setExpiredAt(expiresAt), expiresAt - Date.now());
    return () => window.clearTimeout(timer);
  }, [expiresAt]);
  return (
    <Surface>
      <Stack spacing={2} sx={{ overflowWrap: 'anywhere' }}>
        <Button
          size="small"
          startIcon={<KeyboardBackspaceOutlined />}
          onClick={onBack}
          sx={{ alignSelf: 'flex-start' }}
        >
          {backLabel || 'All reviews'}
        </Button>
        {report.isLoading ? (
          <LinearProgress aria-label="Loading review" />
        ) : expiresAt != null && (expiredAt === expiresAt || Date.now() >= expiresAt) ? (
          <Alert severity="info">This approval has expired.</Alert>
        ) : !review ||
          report.isError ||
          review.productId !== productId ||
          review.ref !== reviewRef ? (
          <Alert
            severity="warning"
            action={<Button onClick={() => report.refetch()}>Retry</Button>}
          >
            Review unavailable. The approval may have expired or the evidence may have changed.
          </Alert>
        ) : (
          <>
            <Assessment
              review={review}
              related={related}
              readOnly={archived || !!review.archived}
              choices={choices}
              pending={control.isPending}
              submit={request => control.mutate(request)}
            />
            {!review.source &&
              related &&
              review.evidenceIds.map(id => {
                const href = related.get(id)?.href;
                if (!href) return null;
                const title = choices.find(c => c.evidenceId === id)?.title;
                return (
                  <Button
                    key={id}
                    component={Link}
                    href={href}
                    sx={{ minWidth: 0, maxWidth: '100%', whiteSpace: 'normal' }}
                  >
                    <span style={{ minWidth: 0, overflowWrap: 'anywhere' }}>
                      View finding: {title || 'Open current result'}
                    </span>
                  </Button>
                );
              })}
          </>
        )}
        {control.isError && (
          <Alert severity="warning">
            Your request wasn&apos;t confirmed. Check the latest status before trying again.
          </Alert>
        )}
      </Stack>
    </Surface>
  );
}

function Assessment({
  review,
  related,
  readOnly,
  choices,
  submit,
  pending,
}: {
  review: ReviewReport;
  related?: RelatedFindings | undefined;
  readOnly: boolean;
  choices: EvidenceChoice[];
  submit: (request: Control) => void;
  pending: boolean;
}) {
  const { checks, step, proposals, final, title, needsRecovery, needsOwner, busy, managerStopped } =
    reviewProgress(review);
  // Observe the list already loaded by OwnerEvidenceReview. Opening a report never reads code.
  const connections = useQuery<ReviewRepositories>({
    queryKey: ['review-repositories', review.productId],
    queryFn: skipToken,
  });
  const names = new Map(choices.map(choice => [choice.evidenceId, choice.title]));
  review.source?.files.forEach(file => names.set(file.id, file.path));
  if (review.source?.repositoryId) names.set(review.source.repositoryId, review.source.repository);
  const active = !readOnly && !review.outcome;
  const hasFixAdvice = !!review.evidenceUpdates?.at(-1)?.advice;
  const recheck = !!review.verification || !!review.verificationReview;
  const groups =
    review.source?.repositoryId &&
    !recheck &&
    !readOnly &&
    review.outcome === 'completed' &&
    final?.status === 'completed'
      ? groupSourceFindings(review.sourceUpdates ?? [])
      : [];
  const findings = groups.length;
  const focused = review.reviewAreas?.some(area => isStudioArea(area) || Object.hasOwn(improvementLabels, area));
  const planBy =
    !review.retainsFindings &&
    !recheck &&
    !readOnly &&
    hasPlanningWindow(review) &&
    (active || !inventoryOnlyForPlanning(review));
  const total = checks.plan.length;
  const canControl =
    active &&
    !review.stopping &&
    !managerStopped &&
    (!review.awaitingFinal || needsOwner) &&
    !!review.revision;
  const missingAssessment =
    !!review.source &&
    review.jobState === 'completed' &&
    checks.received === total &&
    (review.outcome === 'partial' || review.outcome === 'failed');
  return (
    <>
      <Box role="status">
        <Typography variant="h3">{title}</Typography>
        <Typography color="text.secondary" mt={0.5}>
          {review.evidenceIds.length}{' '}
          {review.source?.repositoryId
            ? 'repository'
            : review.source
              ? review.evidenceIds.length === 1
                ? 'file'
                : 'files'
              : review.evidenceIds.length === 1
                ? 'finding'
                : 'findings'}{' '}
          selected ·{' '}
          {readOnly
            ? 'Archived report (read-only)'
            : planBy
              ? 'Plan by ' + planningDeadline(review.expiresAt)
              : 'Available until ' + dateLabel(review.expiresAt)}
        </Typography>
        {active && busy && (
          <LinearProgress
            aria-label="Current step progress"
            sx={{ mt: 2 }}
            {...(step.percent !== null
              ? { variant: 'determinate', value: step.percent }
              : { variant: 'indeterminate' })}
          />
        )}
        {active && busy && (step.description || step.percent !== null) && (
          <Typography mt={1}>
            {step.description || 'Current step'}
            {step.percent !== null && ` · ${step.percent}% of this step`}
          </Typography>
        )}
      </Box>
      {review.source && hasInventory(review) && (
        <Alert severity="info">
          <Typography fontWeight={600}>
            {checks.safeguardsOnly
              ? 'No vulnerability scan'
              : 'Documented safeguards: inventory only'}
          </Typography>
          This inventory lists existing evidence. It does not look for security flaws or run tests.
          Effectiveness unverified.
          {planBy &&
            ' Create work from eligible findings before the deadline. The archived summary cannot be used for new work.'}
          {readOnly &&
            ' This archived summary cannot be used for new work. Existing work is unchanged.'}
        </Alert>
      )}
      {missingAssessment && (
        <Alert severity="warning">
          Codex finished all {total} checks. LoomAI did not finish its assessment. The observations
          below are saved, but any recommendations are provisional.
        </Alert>
      )}
      {final && (
        <Stack spacing={1}>
          {findings > 0 && review.retainsFindings && !review.awaitingFinal ? (
            <Stack alignItems="flex-start" spacing={1}>
              <Typography>{findings === 1 ? '1 suggestion' : findings + ' suggestions'} for this product. No work assigned by the review.</Typography>
              <Button component={Link} variant="contained" href={reviewsFor(review.productId).list()}>
                Open product findings
              </Button>
            </Stack>
          ) : findings > 0 && (
            <Typography>
              {findings === 1 ? '1 finding' : findings + ' findings'} to review. Choose which to
              include in your plan.
            </Typography>
          )}
          {focused &&
            !review.awaitingFinal &&
            review.jobState === 'completed' &&
            checks.received === total && <ImprovementSteps groups={groups} skills={review.skills ?? []} />}
          {(findings > 0 || checks.safeguardsOnly) && final.summary ? (
            <Box component="details">
              <Typography component="summary" sx={{ cursor: 'pointer', fontWeight: 600 }}>
                Original LoomAI summary
              </Typography>
              <Typography>{final.summary}</Typography>
            </Box>
          ) : (
            (final.summary || !missingAssessment) && (
              <Typography>{final.summary || 'No assessment was returned.'}</Typography>
            )
          )}
          {final.coverage && review.prioritizedCount == null && !review.source?.repositoryId && (
            <Typography color="text.secondary">
              Evidence received for {final.coverage.length} of {review.evidenceIds.length} selected
              {review.source ? 'files' : 'findings'}
            </Typography>
          )}
          {!!final.gaps?.length &&
            !(missingAssessment && final.gaps.join('; ') === 'Review incomplete') && (
              <Alert severity="warning">Not covered: {final.gaps.join('; ')}</Alert>
            )}
        </Stack>
      )}
      {review.source?.repositoryId && (
        <>
          {!active && !checks.safeguardsOnly && (
            <Typography color="text.secondary">
              Code review only. Live behavior was not verified.
            </Typography>
          )}
          <ReviewSequence
            review={review}
            checks={checks}
            active={active && busy && review.jobState === 'running'}
            readOnly={readOnly}
          />
        </>
      )}
      {review.stopUnconfirmed ? (
        <Alert severity="warning">LoomAI hasn&apos;t confirmed that the worker has stopped.</Alert>
      ) : (
        review.stopping &&
        active && <Alert severity="info">Waiting for LoomAI to confirm the stop.</Alert>
      )}
      {review.status === 'PAUSED' && !review.inputRequestId && active && !review.stopping && (
        <Alert severity="warning">
          LoomAI paused without asking a question. No further review is confirmed.
        </Alert>
      )}
      {canControl && needsOwner && review.inputRequestId && (
        <ReviewAnswer
          key={review.inputRequestId}
          pending={pending}
          questions={review.questions ?? []}
          onSend={answer =>
            submit({
              action: 'input',
              body: {
                answer,
                expectedRevision: review.revision,
                inputRequestId: review.inputRequestId,
              },
            })
          }
        />
      )}
      {active && needsRecovery && (
        <Box>
          <Typography color="text.secondary" mb={1}>
            {review.jobState === 'completed'
              ? 'The checks finished. Saved results are below, but LoomAI has not confirmed a final assessment.'
              : review.started
                ? 'Some updates may be missing.'
                : 'Retrying uses the original approval and selection.'}
          </Typography>
          <Button
            variant="outlined"
            disabled={pending}
            startIcon={<RefreshOutlined />}
            onClick={() => submit({ action: 'recover', body: {} })}
          >
            {review.started ? 'Recover updates' : 'Retry approved start'}
          </Button>
          {(!review.started || review.offline) && (
            <Box mt={2}>
              <Typography variant="body2" color="text.secondary">
                Withdrawing approval blocks further access, including access to this report. It does
                not confirm a remote stop.
              </Typography>
              <Button
                color="error"
                disabled={pending}
                onClick={() => submit({ action: 'revoke', body: {} })}
              >
                Withdraw approval
              </Button>
            </Box>
          )}
        </Box>
      )}
      {review.evidenceUpdates && (
        <EvidencePriorities review={review} names={names} related={related} />
      )}
      {review.outcome === 'completed' &&
        !recheck &&
        !inventoryOnlyForPlanning(review) &&
        (!readOnly || (review.archived && final?.status === 'completed')) && (
          <JourneyEntry product={review.productId} review={review.ref} />
        )}
      {connections.isSuccess && ownerNoteAreas(review, connections.data).length > 0 && (
        <JourneyEntry product={review.productId} review={review.ref} ownerNotes />
      )}
      {!!review.deliveredMethods?.length && (
        <Box>
          <Typography variant="body2" fontWeight={600}>
            Review methods used
          </Typography>
          <Box component="ul" sx={{ my: 0.5, pl: 3, typography: 'body2', color: 'text.secondary' }}>
            {review.deliveredMethods.map(pin => {
              const [, name, version] = pin.split(':');
              return <li key={pin}>{name && version ? `${name}@${version}` : pin}</li>;
            })}
          </Box>
        </Box>
      )}
      {review.source ? (
        <SourceObservations
          skills={review.skills ?? []}
          orientationOnly={!!focused}
          total={total}
          received={checks.received}
          archived={readOnly}
          source={review.source}
          updates={review.sourceUpdates ?? []}
          selected={review.evidenceIds}
          finished={!!review.outcome}
        />
      ) : (
        review.codexSnapshot && (
          <Box>
            <Typography variant="h5">Codex observations</Typography>
            <Typography variant="body2" color="text.secondary">
              Test snapshot {review.codexSnapshot.slice(0, 12)}
            </Typography>
            <Stack spacing={1} mt={1} aria-live="polite">
              {review.readinessUpdates?.length ? (
                review.readinessUpdates.map(finding => (
                  <Typography key={finding}>{finding}</Typography>
                ))
              ) : (
                <Typography color="text.secondary">
                  {review.outcome ? 'No observations were received.' : 'No observations yet.'}
                </Typography>
              )}
            </Stack>
          </Box>
        )
      )}
      <Divider />
      {(!hasFixAdvice || proposals.length > 0) && (
        <Typography variant="h5">
          {review.source
            ? 'LoomAI assessment'
            : hasFixAdvice
              ? 'Other suggestions'
              : 'AI suggestions'}
        </Typography>
      )}
      {!hasFixAdvice && proposals.length === 0 && (
        <Typography color="text.secondary">
          {final
            ? 'No suggestions were returned. This does not establish launch readiness.'
            : 'No suggestions yet.'}
        </Typography>
      )}
      {proposals.map(item => (
        <Stack key={item.proposalId} spacing={0.5}>
          <Typography variant="body2" fontWeight={600} color="text.secondary">
            {item.status} · Version {item.revision}
          </Typography>
          <Typography>{item.summary}</Typography>
          {item.evidenceRefs?.map(ref => (
            <Typography key={ref} variant="body2" color="text.secondary">
              Evidence: {names.get(review.evidence[ref] ?? '') ?? 'Selected scan finding'}
            </Typography>
          ))}
        </Stack>
      ))}
      <Box component="details">
        <Typography component="summary" sx={{ cursor: 'pointer', fontWeight: 600 }}>
          {review.source?.repositoryId
            ? 'Approved repository'
            : review.source
              ? 'Selected files'
              : 'Selected findings'}
        </Typography>
        {review.evidenceIds.map(id => (
          <Typography key={id} mt={1}>
            {names.get(id) ?? 'Selected scan finding'}
          </Typography>
        ))}
      </Box>
      {canControl && (
        <Button
          color="error"
          sx={{ alignSelf: 'flex-start' }}
          disabled={pending}
          onClick={() => submit({ action: 'cancel', body: { expectedRevision: review.revision } })}
        >
          Cancel review
        </Button>
      )}
    </>
  );
}

function ReviewAnswer({
  questions,
  pending,
  onSend,
}: {
  questions: string[];
  pending: boolean;
  onSend: (answer: string) => void;
}) {
  const [answer, setAnswer] = useState('');
  return (
    <Stack spacing={1}>
      {[...new Set(questions)].map(question => (
        <Typography key={question}>{question}</Typography>
      ))}
      <TextField
        multiline
        minRows={2}
        label="Your answer to LoomAI"
        value={answer}
        onChange={event => setAnswer(event.target.value)}
        disabled={pending}
        slotProps={{ htmlInput: { maxLength: 4096 } }}
      />
      <Button
        variant="contained"
        disabled={!answer.trim() || pending}
        sx={{ alignSelf: 'flex-start' }}
        onClick={() => onSend(answer.trim())}
      >
        Send answer
      </Button>
    </Stack>
  );
}
