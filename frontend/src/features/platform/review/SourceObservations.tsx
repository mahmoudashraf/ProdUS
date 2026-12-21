import { Alert, Box, Divider, Stack, Typography } from '@mui/material';

import {
  checkLabels,
  evidenceKindLabels,
  type ReviewSource,
  type SourceFinding,
  type SourceUpdate,
} from './reviewModel';

export default function SourceObservations({
  source,
  updates,
  selected,
  finished,
  total,
  received,
  archived,
}: {
  source: ReviewSource;
  updates: SourceUpdate[];
  selected: string[];
  finished: boolean;
  total: number;
  received: number;
  archived: boolean;
}) {
  const files = source.files.filter(file => selected.includes(file.id));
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
        return (
          <Stack key={step} spacing={1}>
            <Divider />
            <Typography variant="body2" fontWeight={600} color="text.secondary">
              {step}. {checkLabels[update.topic] ?? update.topic} ·{' '}
              {source.repositoryId
                ? update.reviewedLines != null && update.eligibleFiles != null && update.paths
                  ? `${update.reviewedLines} lines across ${update.paths.length} of ${update.eligibleFiles} eligible files`
                  : update.paths?.length
                    ? `${update.paths.length} cited file${update.paths.length === 1 ? '' : 's'}`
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
            {!update.findings.length && (
              <Typography>
                {update.topic === 'CONTROLS'
                  ? 'No safeguard evidence was reported for this check.'
                  : 'No new issue reported for this check.'}
              </Typography>
            )}
            <Observations update={update} previous={updates.slice(0, i)} />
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

function Observations({ update, previous }: { update: SourceUpdate; previous: SourceUpdate[] }) {
  if (update.topic === 'CONTROLS') {
    return update.findings.map(item => (
      <Stack key={[item.path, item.line, item.evidenceKind, item.title].join(':')} spacing={0.75}>
        <Typography variant="body2" color="text.secondary" fontWeight={600}>
          {evidenceKindLabels[item.evidenceKind] ?? 'Evidence'}
        </Typography>
        <Typography variant="h5" fontSize={17} fontWeight={600}>
          {item.title}
        </Typography>
        <Typography component="code" variant="body2" color="text.secondary">
          {item.path}:{item.line}
        </Typography>
        <Typography>{item.reason}</Typography>
      </Stack>
    ));
  }
  return update.findings.map(finding => {
    const earlier = previous.findIndex(
      check =>
        check.topic !== 'CONTROLS' &&
        check.findings.some(
          item =>
            item.path === finding.path &&
            item.line === finding.line &&
            item.title.trim().toLowerCase() === finding.title.trim().toLowerCase()
        )
    );
    return (
      <Box
        key={[finding.path, finding.line, finding.title].join(':')}
        sx={{ overflowWrap: 'anywhere' }}
      >
        {earlier >= 0 ? (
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
