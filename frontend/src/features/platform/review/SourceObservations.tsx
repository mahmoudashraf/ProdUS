import { Alert, Box, Divider, Link, Stack, Typography } from '@mui/material';

import {
  isInventory,
  areaLabel,
  type SkillCard,
  isStudioArea,
  evidenceKindLabels,
  improvementLabels,
  type ReviewSource,
  type SourceFinding,
  type SourceUpdate,
} from './reviewModel';
import { groupSourceFindings } from './sourceFindings';

const observationId = (step: number, index: number) => 'observation-' + step + '-' + index;
const rank = (finding: SourceFinding) =>
  finding.confidence === 'low'
    ? 3
    : finding.priority === 'high'
      ? 0
      : finding.priority === 'medium'
        ? 1
        : 2;

export function ImprovementSteps({
  groups,
  skills,
}: {
  skills?: SkillCard[];
  groups: ReturnType<typeof groupSourceFindings>;
}) {
  // Keep the approved order within a priority. The report and its citation coordinates never move.
  const steps = groups
    .filter(group => group.citations.length && group.finding.recommendation)
    .sort((a, b) => rank(a.finding) - rank(b.finding));
  if (!steps.length) return null;
  return (
    <Box component="section" aria-label="Suggested improvements" sx={{ pb: 1 }}>
      <Typography variant="h4" component="h3" fontWeight={600}>
        Suggested improvements
      </Typography>
      <Box component="ol" sx={{ pl: 3, my: 0, overflowWrap: 'anywhere' }}>
        {steps.map(({ finding, citations, id }) => {
          const first = citations[0]!;
          const confirm = finding.confidence === 'low';
          return (
            <Box component="li" key={id} sx={{ py: 1.25, '&::marker': { fontWeight: 600 } }}>
              <Typography fontWeight={600}>
                {confirm ? finding.title : finding.recommendation}
              </Typography>
              <Typography variant="body2" color="text.secondary" my={0.5}>
                {confirm ? 'Confirm first: ' + finding.verify : finding.impact}
              </Typography>
              <Stack direction="row" alignItems="baseline" flexWrap="wrap" columnGap={1.5}>
                <Typography variant="body2" color="text.secondary">
                  {confirm ? 'Needs confirmation' : 'Priority: ' + finding.priority}
                </Typography>
                <Link
                  href={'#' + observationId(first.step, first.index)}
                  variant="body2"
                  underline="always"
                >
                  {areaLabel(first.topic, skills)}: {first.path}:{first.line}
                </Link>
              </Stack>
            </Box>
          );
        })}
      </Box>
    </Box>
  );
}

export default function SourceObservations({
  source,
  updates,
  selected,
  finished,
  total,
  received,
  archived,
  orientationOnly = false,
  skills,
}: {
  source: ReviewSource;
  updates: SourceUpdate[];
  selected: string[];
  finished: boolean;
  total: number;
  received: number;
  archived: boolean;
  orientationOnly?: boolean;
  skills?: SkillCard[];
}) {
  const files = source.files.filter(file => selected.includes(file.id));
  const focused =
    orientationOnly ||
    updates.some(
      update => isStudioArea(update.topic) || Object.hasOwn(improvementLabels, update.topic)
    );
  const repeats = new Map<string, number>();
  for (const { citations } of groupSourceFindings(updates)) {
    const [first, ...others] = citations;
    if (!first) continue;
    for (const { step, index } of others) repeats.set(step + ':' + index, first.step);
  }
  return (
    <Stack spacing={1.5} aria-live="polite">
      <Box>
        <Typography variant="h5" fontWeight={600}>
          Codex observations
        </Typography>
        <Typography color="text.secondary" variant="body2">
          {source.repository} · Pinned commit {source.revision}
        </Typography>
      </Box>
      {finished && !archived && received < total && (
        <Alert severity="warning">
          Received {received} of {total} planned checks. The assessment is incomplete.
        </Alert>
      )}
      {!updates.length && (
        <Typography color="text.secondary">
          {archived
            ? 'Detailed observations are unavailable in this archive.'
            : finished
              ? 'No code observations were received.'
              : 'Waiting for the first result.'}
        </Typography>
      )}
      {updates.map((update, i) => {
        const step = i + 1;
        const cited = new Set(
          [
            ...(update.paths ?? []),
            ...update.findings.map(finding => finding.path),
            update.verification?.path,
          ].filter(Boolean)
        ).size;
        const orientation = focused && update.topic === 'OVERVIEW' && !update.findings.length;
        return (
          <Stack key={step} spacing={1}>
            <Divider />
            <Typography variant="body2" fontWeight={600} color="text.secondary">
              {step}. {areaLabel(update.topic, skills)} ·{' '}
              {source.repositoryId
                ? update.reviewedLines != null && update.eligibleFiles != null && update.paths
                  ? `${update.reviewedLines} lines across ${update.paths.length} of ${update.eligibleFiles} eligible files`
                  : cited
                    ? `${cited} cited file${cited === 1 ? '' : 's'}`
                    : orientation
                      ? 'Repository orientation'
                      : 'No files cited'
                : update.focus.map(n => files[n - 1]?.path.split('/').pop()).join(', ')}
            </Typography>
            {source.repositoryId &&
              update.paths?.map(path => (
                <Typography
                  key={path}
                  variant="body2"
                  color="text.secondary"
                  sx={{ overflowWrap: 'anywhere' }}
                >
                  {path}
                </Typography>
              ))}
            {!update.findings.length && !orientation && (
              <Typography>
                {isInventory(update.topic)
                  ? 'No safeguard evidence was reported for this check.'
                  : update.topic === 'OVERVIEW'
                    ? 'The overview returned no observations.'
                    : 'No new issue reported for this check.'}
              </Typography>
            )}
            <Observations update={update} step={i} repeats={repeats} />
          </Stack>
        );
      })}
      <Typography color="text.secondary" variant="body2">
        {source.repositoryId
          ? 'These checks cover only the code Codex read.'
          : 'These checks cover selected files only.'}{' '}
        They don&apos;t establish launch readiness or verify a live deployment.
      </Typography>
    </Stack>
  );
}

function Observations({
  update,
  step,
  repeats,
}: {
  update: SourceUpdate;
  step: number;
  repeats: Map<string, number>;
}) {
  return update.findings.map((finding, index) => {
    const id = step + ':' + index;
    if ('evidenceKind' in finding) {
      return (
        <Stack key={id} spacing={0.75}>
          <Typography variant="body2" color="text.secondary" fontWeight={600}>
            {evidenceKindLabels[finding.evidenceKind] ?? 'Evidence'}
          </Typography>
          <Typography variant="h5" fontSize={17} fontWeight={600}>
            {finding.title}
          </Typography>
          <Typography component="code" variant="body2" color="text.secondary">
            {finding.path}:{finding.line}
          </Typography>
          <Typography>{finding.reason}</Typography>
        </Stack>
      );
    }
    const earlier = repeats.get(id);
    return (
      <Box
        key={id}
        id={observationId(step, index)}
        tabIndex={-1}
        sx={{ overflowWrap: 'anywhere', scrollMarginTop: 112 }}
      >
        {earlier != null ? (
          <Box component="details">
            <Typography component="summary" sx={{ cursor: 'pointer', fontWeight: 600 }}>
              Also reported in check {earlier + 1}: {finding.title}
            </Typography>
            <FindingDetails finding={finding} />
          </Box>
        ) : (
          <>
            <Typography variant="h5" fontSize={17} fontWeight={600}>
              {finding.title}
            </Typography>
            <FindingDetails finding={finding} />
          </>
        )}
      </Box>
    );
  });
}

function FindingDetails({ finding }: { finding: SourceFinding }) {
  return (
    <Stack spacing={0.75} mt={0.75}>
      <Typography
        variant="body2"
        fontWeight={600}
        color={finding.priority === 'high' ? 'error.main' : 'text.secondary'}
      >
        {finding.confidence === 'low' ? 'Needs confirmation' : 'Priority: ' + finding.priority} ·
        Confidence: {finding.confidence}
      </Typography>
      <Typography>{finding.impact}</Typography>
      <Typography component="code" variant="body2" color="text.secondary">
        {finding.path}:{finding.line}
      </Typography>
      <Typography>{finding.reason}</Typography>
      <Typography>
        <strong>Next step:</strong> {finding.recommendation}
      </Typography>
      <Typography>
        <strong>Check the fix:</strong> {finding.verify}
      </Typography>
      <Typography variant="body2" color="text.secondary">
        Suggested service: {finding.service}
      </Typography>
    </Stack>
  );
}
