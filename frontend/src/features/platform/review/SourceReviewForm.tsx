'use client';

import CodeOutlined from '@mui/icons-material/CodeOutlined';
import { Alert, Box, Button, Checkbox, FormControlLabel, Stack, Typography } from '@mui/material';
import { useState } from 'react';

import ReviewAreas from './ReviewAreas';
import {
  isInventory,
  defaultAreas,
  areaLabel,
  type SkillCard,
  reviewCapacity,
  reservedFollowUps,
  reviewDuration,
  type ReviewAllowance,
  type ReviewArea,
  type ReviewOptions,
  type ReviewPackage,
  type ReviewSelection,
  type ReviewSource,
} from './reviewModel';

type FormProps = {
  starting: boolean;
  refreshing: boolean;
  onStart: (selection: ReviewSelection) => void;
  showSource?: boolean;
  recheckTopic?: ReviewArea;
};

function reservationTotal(rate: ReviewAllowance['reservationMicrosPerTurn'], topics: number) {
  if (rate == null || !Number.isSafeInteger(rate) || rate <= 0) return null;
  const total = rate * (1 + topics);
  return Number.isSafeInteger(total) ? total : null;
}

function AllowanceImpact({
  allowance,
  topics,
  micros,
}: {
  allowance: ReviewAllowance;
  topics: number;
  micros: number | null;
}) {
  const { reservationStarts, timeLimitSeconds } = allowance;
  const starts = reservationStarts ?? 1;
  const optional = reservedFollowUps(allowance.decisionProfile, topics);
  const turns = 1 + topics + optional;
  return (
    <Box aria-live="polite">
      <Typography variant="body2" fontWeight={600}>
        Allowance: {starts} {starts === 1 ? 'start' : 'starts'} · {turns} turns (1 overview +{' '}
        {topics} selected {topics === 1 ? 'topic' : 'topics'}
        {optional > 0 && (allowance.decisionProfile?.profile?.id === 'adaptive.v2'
          ? ' + 1 optional follow-up to recheck or discover findings in the same topic and session'
          : ' + 1 optional follow-up on those findings in the same session')})
      </Typography>
      <Typography variant="body2" color="text.secondary">
        {micros != null
          ? 'Budget reservation: USD ' +
            (micros / 1_000_000).toLocaleString('en-US', {
              minimumFractionDigits: 2,
              maximumFractionDigits: 6,
            }) +
            '. This is a reservation, not a bill.'
          : 'Budget reservation unavailable. Refresh to check the amount before approving.'}
      </Typography>
      <Typography variant="body2" color="text.secondary">
        {allowance.decisionProfile ? reviewDuration(allowance.decisionProfile)
          : timeLimitSeconds != null && timeLimitSeconds > 0 && Number.isSafeInteger(timeLimitSeconds)
          ? `Start authorization: up to ${timeLimitSeconds} seconds. This is not a review duration estimate.`
          : 'Start authorization time limit unavailable.'}
      </Typography>
    </Box>
  );
}

export default function SourceReviewForm({
  options,
  ...props
}: FormProps & { options: ReviewOptions }) {
  const { source, sourceScanId: scanId = null, codexSnapshot: snapshot } = options;
  if (!source || !snapshot) return null;
  const { availableAreas, maxAreas } = reviewCapacity(options);
  // A refreshed source or owner allowance needs a new approval and idempotency key.
  return (
    <SourceSelection
      key={JSON.stringify([
        source.repositoryId,
        source.revision,
        scanId,
        snapshot,
        maxAreas,
        availableAreas,
        props.recheckTopic,
        options.reviewPackages,
        options.skills,
        options.reservationStarts,
        options.reservationMicrosPerTurn,
        options.decisionProfile?.pin,
        options.timeLimitSeconds,
      ])}
      allowance={options}
      source={source}
      scanId={scanId}
      snapshot={snapshot}
      availableAreas={availableAreas}
      packages={options.reviewPackages ?? []}
      skills={options.skills ?? []}
      maxAreas={maxAreas}
      {...props}
    />
  );
}

function SourceSelection({
  allowance,
  source,
  scanId,
  snapshot,
  starting,
  refreshing,
  onStart,
  showSource = true,
  recheckTopic,
  availableAreas,
  packages,
  skills,
  maxAreas,
}: FormProps & {
  allowance: ReviewAllowance;
  source: ReviewSource;
  scanId: string | null;
  snapshot: string;
  availableAreas: ReviewArea[];
  packages: ReviewPackage[];
  skills: SkillCard[];
  maxAreas: number;
}) {
  const { repositoryId } = source;
  const pending = starting || refreshing;
  const [selected, setSelected] = useState<string[]>(repositoryId ? [repositoryId] : []);
  const [approved, setApproved] = useState(false);
  const [areas, setAreas] = useState<ReviewArea[]>(() =>
    (recheckTopic ? [recheckTopic] : defaultAreas.map(area =>
      availableAreas.includes(area) ? area : (`SK_LIB_${area}` as ReviewArea)
    ))
      .filter(area => availableAreas.includes(area))
      .slice(0, maxAreas)
  );
  const chosenSkills = skills.filter(skill => areas.includes(skill.area));
  const retain = !recheckTopic && chosenSkills.some(skill => !isInventory(skill.area));
  const reservation = reservationTotal(
    allowance.reservationMicrosPerTurn,
    areas.length + reservedFollowUps(allowance.decisionProfile, areas.length)
  );
  const valid =
    !!selected.length &&
    (!repositoryId ||
      (areas.length > 0 &&
        areas.length <= maxAreas &&
        areas.every(area => availableAreas.includes(area))));
  const [requestId, setRequestId] = useState('');
  const canApprove = valid && (!repositoryId || reservation !== null) &&
    (!allowance.decisionProfile || (retain && !areas.some(isInventory)));
  const all = selected.length === source.files.length;
  const change = (ids: string[]) => {
    setSelected(ids);
    setApproved(false);
    setRequestId('');
  };

  return (
    <Stack
      spacing={showSource ? 2 : 1.5}
      sx={{ overflowWrap: 'anywhere' }}
      component="form"
      onSubmit={event => {
        event.preventDefault();
        if (!approved || !canApprove || pending) return;
        const key = requestId || crypto.randomUUID();
        setRequestId(key);
        onStart({
          scanId,
          requestId: key,
          evidenceIds: selected,
          approveReadOnlyReview: true,
          approvedCodexSnapshot: snapshot,
          approvedSourceRevision: source.revision,
          ...(repositoryId && reservation !== null
            ? {
                approveNativeCheckout: true as const,
                ...(retain ? { retainFindings: true as const } : {}),
                reviewAreas: areas,
                approvedReservationMicros: reservation,
                ...(allowance.decisionProfile ? { approvedDecisionProfile: allowance.decisionProfile.pin } : {}),
                ...(chosenSkills.length
                  ? {
                      approvedSkillDigests: Object.fromEntries(
                        chosenSkills.map(skill => [skill.area, skill.digest])
                      ),
                    }
                  : {}),
              }
            : {}),
        });
      }}
    >
      {showSource && (
        <Box>
          <Typography variant="h5">{source.repository}</Typography>
          <Typography variant="body2" color="text.secondary">
            Pinned commit {source.revision}
          </Typography>
        </Box>
      )}
      {repositoryId ? (
        <Stack spacing={1}>
          {recheckTopic ? (
            <Typography fontWeight={600}>Recheck: {areaLabel(recheckTopic, skills)}</Typography>
          ) : (
            <ReviewAreas
              areas={areas}
              packages={packages}
              skills={skills}
              availableAreas={availableAreas}
              max={maxAreas}
              disabled={pending}
              onPreview={() => setApproved(false)}
              onChange={next => {
                setAreas(next);
                setApproved(false);
                setRequestId('');
              }}
            />
          )}
          <Typography color="text.secondary" variant="body2">
            This review covers the pinned commit only. It is not a security assessment or a live
            deployment check.
          </Typography>
          <Typography color="text.secondary" variant="body2">
            ProdUS gives Codex an isolated local checkout of the complete approved repository
            revision. Codex can read and search files throughout the review with its native
            read-only tools. It can run local inspection commands, but cannot write to the
            repository.
          </Typography>
          <Typography color="text.secondary" variant="body2">
            LoomAI receives findings and file references for the checks you approve.
            {retain && ' ProdUS saves suggestions and citations in product findings beyond the review window. Nothing is assigned automatically.'}
          </Typography>
          {valid && (
            <AllowanceImpact allowance={allowance} topics={areas.length} micros={reservation} />
          )}
          {areas.some(isInventory) && (
            <Alert severity="info">
              {retain || areas.length === 1
                ? 'Documented safeguards are for reference only. They cannot become tasks.'
                : 'With Documented safeguards selected, you have one hour from approval to create work from other findings. The review runs within that hour. After that, the saved report is read-only. Existing work stays available.'}
            </Alert>
          )}
        </Stack>
      ) : (
        <Box>
          <FormControlLabel
            control={
              <Checkbox
                checked={all}
                indeterminate={!all && !!selected.length}
                disabled={pending}
                onChange={() => change(all ? [] : source.files.map(f => f.id))}
              />
            }
            label={`All files in this snapshot (${source.files.length})`}
          />
          <Box sx={{ maxHeight: 300, overflowY: 'auto', borderBlock: 1, borderColor: 'divider' }}>
            {source.files.map(file => {
              const checked = selected.includes(file.id);
              return (
                <Stack
                  key={file.id}
                  component="label"
                  direction="row"
                  alignItems="center"
                  sx={{
                    cursor: 'pointer',
                    py: 0.75,
                    pr: 1,
                    bgcolor: checked ? 'action.selected' : undefined,
                    '&:hover': { bgcolor: 'action.hover' },
                    '& + &': { borderTop: 1, borderColor: 'divider' },
                  }}
                >
                  <Checkbox
                    checked={checked}
                    disabled={pending}
                    onChange={() =>
                      change(
                        checked ? selected.filter(id => id !== file.id) : [...selected, file.id]
                      )
                    }
                  />
                  <Box sx={{ minWidth: 0 }}>
                    <Typography fontWeight={600}>{file.path.split('/').pop()}</Typography>
                    {file.path.includes('/') && (
                      <Typography variant="body2" color="text.secondary">
                        {file.path.slice(0, file.path.lastIndexOf('/'))}
                      </Typography>
                    )}
                  </Box>
                </Stack>
              );
            })}
          </Box>
        </Box>
      )}
      <Typography color="text.secondary">
        {repositoryId ? (
          <>
            File paths and contents Codex inspects may be sent to OpenAI for analysis. Redaction is
            not guaranteed. <strong>Remove sensitive material before approval.</strong>
          </>
        ) : (
          <>
            Codex sends the selected code to OpenAI for performance and reliability checks only.
            LoomAI receives findings and file references and can request follow-up checks in the
            same conversation. No code is run or changed.
          </>
        )}
      </Typography>
      <FormControlLabel
        control={
          <Checkbox
            checked={approved}
            disabled={pending || !canApprove}
            onChange={event => setApproved(event.target.checked)}
          />
        }
        label={
          repositoryId
            ? 'I approve a read-only review of the entire repository at this commit with OpenAI and LoomAI, limited to the overview and selected skills in the order shown.'
            : 'I approve this review of the selected files with OpenAI and LoomAI.'
        }
      />
      <Button
        type="submit"
        variant="contained"
        startIcon={<CodeOutlined />}
        disabled={!approved || !canApprove || pending}
        sx={{ alignSelf: { sm: 'flex-start' }, minHeight: 44 }}
      >
        {starting
          ? 'Starting review…'
          : repositoryId
            ? 'Review repository'
            : 'Review selected code'}
      </Button>
    </Stack>
  );
}
