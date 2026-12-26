import { Alert, Box, Button, Stack, Typography } from '@mui/material';
import { IconBriefcase, IconFileCheck, IconSparkles } from '@tabler/icons-react';
import Link from 'next/link';
import { ownerActionForCategory, ownerCategoryFromSignal } from '../ownerWorkspaceModel';
import { formatLabel } from '../PlatformComponents';
import type { ProductScannerSummary, ProjectWorkspace, ScannerRiskThread as Risk } from '../types';
import useReviewOptions from '../review/useReviewOptions';
import { ReviewPage, Focus, Split, Next } from './ReviewLayout';
import { FindingStatus } from './Findings';
import SavedSecurityFix from './SavedSecurityFix';
import { open, fixed, when, type ReviewLinks } from './reviews';

export type DetailProps = {
  risk: Risk;
  summary: ProductScannerSummary;
  spaces: ProjectWorkspace[];
  links: ReviewLinks;
  href: string;
};
export function linkedEvidence(risk: Risk, summary: ProductScannerSummary) {
  if (risk.currentEvidenceId) return risk.currentEvidenceId;
  const finding = summary.findings.find(f => f.id === risk.currentFindingId);
  return (
    finding?.evidenceItemId ||
    summary.evidence.find(e => !!risk.currentFindingId && e.findingId === risk.currentFindingId)?.id
  );
}
export function FindingDetails({
  risk: r,
  summary,
  spaces,
  links,
  href,
  parent,
  back,
  onDecision,
}: DetailProps & { parent: string; back: string; onDecision: (id: string) => void }) {
  const workspace = spaces.find(w => w.id === r.workspaceId);
  const enabled = !!summary.ownerReviewEnabled;
  const { data: options } = useReviewOptions(summary.product.id, enabled);
  const finding = summary.findings.find(f => f.id === r.currentFindingId);
  const evidence = linkedEvidence(r, summary);
  const eligible =
    enabled &&
    evidence &&
    options?.choices.some(c => c.evidenceId === evidence) &&
    (options.ownerEvidence || (!options.source && !options.codexSnapshot));
  const source = summary.recentRuns.find(run => run.id === r.lastSeenScanRunId);
  const security = r.securityFinding && open(r) && options?.ownerEvidence;
  const service = r.recommendedModule;
  const action =
    service?.ownerOutcome ||
    ownerActionForCategory(ownerCategoryFromSignal(r.sourceTool, r.readinessArea, r.title));
  const report = r.lastFixedScanRunId && fixed(r) ? r.lastFixedScanRunId : r.lastSeenScanRunId;
  return (
    <ReviewPage title={r.title} parent={parent} back={back} sub={<FindingStatus risk={r} />}>
      <Split
        aside={
          <>
            {r.workspaceId ? (
              <Focus
                title={workspace?.name || 'Workspace unavailable'}
                kicker={
                  <>
                    <IconBriefcase size={18} />
                    In a workspace
                  </>
                }
              >
                <Typography>{service?.name || 'Service not recorded'}</Typography>
                <Typography variant="body2">
                  {r.owner?.email || 'Finding owner not assigned'}
                </Typography>
                {workspace && (
                  <Next href={links.scopedWorkspace(workspace.id, href)}>Open workspace</Next>
                )}
              </Focus>
            ) : (
              open(r) && (
                <Focus
                  title={service?.name || 'Choose a service'}
                  kicker={
                    <>
                      <IconBriefcase size={18} />
                      {r.serviceMappingChangedAt ? 'Selected service' : 'Suggested service'}
                    </>
                  }
                >
                  <Typography>
                    {finding?.mappingReason && !r.serviceMappingChangedAt
                      ? finding.mappingReason
                      : service?.description || 'Select the service responsible for this fix.'}
                  </Typography>
                  <Next href={href + '&task=service'}>
                    {service ? 'Review service' : 'Choose service'}
                  </Next>
                </Focus>
              )
            )}
            {!open(r) && r.workspaceId && workspace && (
              <Button component={Link} href={href + '&task=remove'}>
                Remove from workspace
              </Button>
            )}
            {open(r) && r.workspaceId && workspace && (
              <Button component={Link} href={href + '&task=service'}>
                Change service
              </Button>
            )}
            {open(r) && (
              <Button component={Link} href={href + '&task=help'}>
                Explore expert help
              </Button>
            )}
            {!open(r) && !r.workspaceId && (
              <Typography>
                {fixed(r) ? 'The latest check confirmed this fix.' : 'Decision recorded.'}
              </Typography>
            )}
          </>
        }
      >
        <Typography>{r.businessRisk || r.description}</Typography>
        <Stack direction="row" alignItems="center" gap={0.75} color="text.secondary">
          <IconFileCheck size={17} />
          <Typography variant="body2">
            {[
              source?.triggerType === 'EXTERNAL_IMPORT' && 'Imported report',
              r.sourceTool,
              r.affectedComponent,
              source && when(source.completedAt || source.createdAt),
            ]
              .filter(Boolean)
              .join(' · ') || 'Source not recorded'}
          </Typography>
        </Stack>
        {open(r) && (
          <>
            {r.savedFix ? (
              <SavedSecurityFix risk={r} />
            ) : (
              <>
                <Typography variant="h4" component="h2">How to fix it</Typography>
                <Typography>{action}</Typography>
              </>
            )}
            {security && eligible && (
              <Button component={Link} href={href.replace('view=risks', 'view=review')}
                startIcon={<IconSparkles size={17} />} sx={{ alignSelf: 'start', minHeight: 44 }}>
                {r.savedFix ? 'Review again with Codex' : 'Ask Codex for a suggested fix'}
              </Button>
            )}
            {r.evidenceRequired && (
              <Typography color="text.secondary">To verify: {r.evidenceRequired}</Typography>
            )}
            {r.currentState === 'INCOMPLETE_CHECK' && (
              <Alert severity="warning">The last check did not confirm a fix.</Alert>
            )}
            <Button
              component={Link}
              href={href + '&task=check'}
              variant="outlined"
              sx={{ alignSelf: 'start', minHeight: 44 }}
            >
              Check a fix
            </Button>
          </>
        )}
      </Split>
      <Box borderTop={1} borderColor="divider" pt={2}>
        <Typography variant="h4" component="h2" mb={1}>
          Evidence and history
        </Typography>
        {r.businessRisk && r.description !== r.businessRisk && (
          <Typography>{r.description}</Typography>
        )}
        {r.acceptedReason && <Typography>Decision: {r.acceptedReason}</Typography>}
        <Typography variant="body2" color="text.secondary">
          {[
            formatLabel(r.severity),
            r.sourceRuleId,
            r.serviceMappingNote,
            r.scannerSuggestedModule && r.serviceMappingChangedAt
              ? 'Originally suggested: ' + r.scannerSuggestedModule.name
              : null,
            r.reviewDueOn ? 'Review by ' + r.reviewDueOn : null,
          ]
            .filter(Boolean)
            .join(' · ')}
        </Typography>
        <Stack direction="row" flexWrap="wrap" gap={1} mt={1}>
          {finding && <Button onClick={() => onDecision(finding.id)}>Evidence & decisions</Button>}
          {report && (
            <Button component={Link} href={links.run(report)}>
              {fixed(r) ? 'Verification report' : 'Last report'}
            </Button>
          )}
          {r.firstSeenScanRunId && r.firstSeenScanRunId !== report && (
            <Button component={Link} href={links.run(r.firstSeenScanRunId)}>
              First seen
            </Button>
          )}
          {eligible && !security && (
            <Button
              component={Link}
              href={href.replace('view=risks', 'view=review')}
              startIcon={<IconSparkles size={17} />}
            >
              Ask for an AI review
            </Button>
          )}
        </Stack>
      </Box>
    </ReviewPage>
  );
}
