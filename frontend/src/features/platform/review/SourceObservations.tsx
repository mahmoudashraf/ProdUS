import { Alert, Box, Divider, Stack, Typography } from '@mui/material';

import type { ReviewSource, SourceUpdate } from './reviewModel';

export default function SourceObservations({
  source,
  updates,
  selected,
  finished,
  total,
}: {
  source: ReviewSource;
  updates: SourceUpdate[];
  selected: string[];
  finished: boolean;
  total: number;
}) {
  const files = source.files.filter(file => selected.includes(file.id));
  return (
    <Stack spacing={1.5} aria-live="polite">
      <Box>
        <Typography variant="h5" fontWeight={600}>
          Codex observations
        </Typography>
        <Typography color="text.secondary" variant="body2">
          {source.repository} · {source.revision.slice(0, 12)}
        </Typography>
      </Box>
      {finished && updates.length < total && (
        <Alert severity="warning">
          Received {updates.length} of {total} planned checks. The assessment is incomplete.
        </Alert>
      )}
      {!updates.length && (
        <Typography color="text.secondary">
          {finished ? 'No code observations were received.' : 'Waiting for the first result.'}
        </Typography>
      )}
      {updates.map((update, i) => (
        <Stack key={update.topic} spacing={1}>
          <Divider />
          <Typography variant="body2" fontWeight={600} color="text.secondary">
            {i + 1}. {update.topic[0] + update.topic.slice(1).toLowerCase()} ·{' '}
            {source.repositoryId
              ? update.reviewedLines != null && update.eligibleFiles != null
                ? `${update.reviewedLines} lines across ${update.paths?.length} of ${update.eligibleFiles} eligible files`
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
            <Typography>No new issue reported for this check.</Typography>
          )}
          {update.findings.map((finding, index) => {
            const earlier = updates
              .slice(0, i)
              .findIndex(check =>
                check.findings.some(
                  previous =>
                    previous.path === finding.path &&
                    previous.line === finding.line &&
                    previous.title.trim().toLowerCase() === finding.title.trim().toLowerCase()
                )
              );
            return (
              <Box key={index} sx={{ overflowWrap: 'anywhere' }}>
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
          })}
        </Stack>
      ))}
      <Typography color="text.secondary" variant="body2">
        {source.repositoryId
          ? 'These checks cover only the code Codex read.'
          : 'These checks cover selected files only.'}{' '}
        They don&apos;t establish launch readiness.
      </Typography>
    </Stack>
  );
}

function FindingDetails({ finding }: { finding: SourceUpdate['findings'][number] }) {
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
