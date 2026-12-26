import { Alert, Button, Stack, Typography } from '@mui/material';
import { IconArrowRight, IconBookmark } from '@tabler/icons-react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { postJson } from '../api';
import { open, reviewsFor } from '../technical/reviews';
import { reviewPath, type RelatedFindings, type ReviewReport } from './reviewModel';

export default function SecurityFixHandoff({
  review,
  focus,
  related,
}: {
  review: ReviewReport;
  focus: string;
  related: RelatedFindings | undefined;
}) {
  const client = useQueryClient();
  const evidenceId = review.evidence[focus];
  const match = evidenceId && related?.get(evidenceId);
  const save = useMutation({
    retry: false,
    mutationFn: async () => {
      if (!match) throw Error('Finding unavailable');
      const body = {
        productId: review.productId,
        riskId: match.risk.id,
        evidenceId,
        previousFixId: match.risk.savedFix?.id ?? null,
      };
      const receipt = await postJson<{ riskId: string; fixId: string }, typeof body>(
        reviewPath + '/' + encodeURIComponent(review.ref) + '/security-fix',
        body
      );
      if (receipt.riskId !== body.riskId || !receipt.fixId) throw Error('Save not confirmed');
      return receipt;
    },
    onSettled: async () => {
      await Promise.all([
        client.invalidateQueries({ queryKey: ['scanner-current-risks', review.productId] }),
        client.invalidateQueries({ queryKey: ['workspace-current-risks'] }),
      ]);
    },
  });

  if (
    review.source ||
    review.archived ||
    review.outcome !== 'completed' ||
    review.awaitingFinal ||
    review.jobState !== 'completed' ||
    review.expiresAt <= Date.now() ||
    !review.timeline.some(e => e.type === 'final' && e.status === 'completed')
  )
    return null;
  if (
    !match ||
    !match.risk.securityFinding ||
    match.risk.productProfileId !== review.productId ||
    !match.risk.currentFindingId ||
    match.risk.currentEvidenceId !== evidenceId ||
    !review.evidenceIds.includes(evidenceId) ||
    !open(match.risk)
  ) {
    return (
      <Typography variant="body2">
        No matching open security finding. This advice is for reference only.
      </Typography>
    );
  }
  const { risk, href } = match;
  const saved = risk.savedFix;
  const advice = review.evidenceUpdates?.at(-1)?.advice;
  const included =
    saved &&
    saved.findingId === risk.currentFindingId &&
    saved.fix === advice?.fix &&
    saved.verification === advice.verification &&
    saved.limitation === advice.limitation;
  const workspace = risk.workspaceId;
  return (
    <Stack spacing={1} alignItems="start" pt={1}>
      {included || (save.data?.riskId === risk.id && (!saved || saved.id === save.data.fixId)) ? (
        <>
          <Typography fontWeight={600}>
            Suggestion saved. The fix still needs verification.
          </Typography>
          <Button
            component={Link}
            variant="contained"
            endIcon={<IconArrowRight size={18} />}
            href={
              workspace
                ? reviewsFor(review.productId).scopedWorkspace(workspace, href)
                : href + '&task=service'
            }
          >
            {workspace ? 'Open workspace finding' : 'Assign to workspace'}
          </Button>
        </>
      ) : (
        <>
          <Typography variant="body2">
            Save this advice with the finding. Members of its assigned workspace can see it.
          </Typography>
          <Button
            startIcon={<IconBookmark size={18} />}
            variant="contained"
            disabled={save.isPending}
            onClick={() => save.mutate()}
          >
            {save.isPending
              ? 'Saving...'
              : saved
                ? 'Replace saved suggestion'
                : 'Save suggested fix'}
          </Button>
          {save.isError && (
            <Alert severity="warning">
              Save not confirmed. Reopen the finding to check its latest status.
            </Alert>
          )}
        </>
      )}
    </Stack>
  );
}
