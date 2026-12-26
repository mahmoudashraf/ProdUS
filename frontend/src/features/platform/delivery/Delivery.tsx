import { Box, Button, Typography } from '@mui/material';
import {
  IconFileCheck,
  IconClipboardCheck,
  IconHistory,
  IconMessage,
  IconReport,
  IconAlertCircle,
  IconPackage,
} from '@tabler/icons-react';
import Link from 'next/link';

import { ReviewPage, Split, Row, Next } from '../technical/ReviewLayout';
import WorkspaceProofEvidencePanel from '../WorkspaceProofEvidencePanel';
import WorkspaceProofReadinessPanel from '../WorkspaceProofReadinessPanel';

import Acceptance from './Acceptance';
import { Blocked } from './Controls';
import Milestones from './Milestones';
import { Section, StepRow } from './Rows';
import type { Props } from './useDelivery';

export default function Delivery({ w }: Props) {
  const { links: l, data: d, summary: s, actions: a, ui, workspace, product, proofView: view } = w;
  if (view === 'steps') return <Milestones w={w} />;
  if (view === 'acceptance') return <Acceptance w={w} />;
  if (view === 'proof') {
    const form = ui.scannerUploadForm;
    return (
      <ReviewPage parent={l.delivery} back="Delivery" title="Proof" sub={workspace.name}>
        {w.unavailable('evidence', 'files') ? (
          <Blocked w={w} />
        ) : (
          <>
            <Box>
              {d.scannerEvidenceList.map(e => (
                <Row
                  icon={<IconFileCheck size={18} />}
                  key={e.id}
                  title={e.title}
                  hint={[
                    e.source,
                    e.confidenceLevel,
                    e.redactionStatus,
                    e.redactionStatus === 'NONE' && e.summary,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                  href={e.milestoneId ? l.milestone(e.milestoneId) : l.proof('readiness')}
                />
              ))}
              {!d.scannerEvidenceList.length && <Typography>No scan proof on file yet.</Typography>}
            </Box>
            {d.evidencePanel('WORKSPACE', workspace.id)}
            {w.check && (
              <details>
                <summary>Import a scan report</summary>
                <WorkspaceProofEvidencePanel
                  uploadOnly
                  workspaceId={workspace.id}
                  proofFileCount={d.scopedAttachments('WORKSPACE', workspace.id).length}
                  scannerEvidenceList={d.scannerEvidenceList}
                  milestoneList={d.milestoneList}
                  selectedMilestone={undefined}
                  scannerUploadForm={form}
                  isUploadingScannerEvidence={a.uploadScannerEvidence.isPending}
                  canSubmitScannerEvidence={!!form.toolName.trim() && !!form.artifactPayload.trim()}
                  onScannerUploadFormChange={ui.setScannerUploadForm}
                  onSubmitScannerEvidence={() => a.uploadScannerEvidence.mutate()}
                  evidencePanel={d.evidencePanel}
                />
              </details>
            )}
          </>
        )}
      </ReviewPage>
    );
  }
  if (view === 'readiness')
    return (
      <ReviewPage
        parent={l.delivery}
        back="Delivery"
        title="Readiness and reports"
        action={w.canShare && <Next href={l.report('readiness')}>View workspace report</Next>}
        sub={workspace.name}
      >
        {w.unavailable('check results') ? (
          <Blocked w={w} />
        ) : (
          <WorkspaceProofReadinessPanel
            canRefresh={w.manage}
            isGeneratingLaunchReport={a.generateLaunchReadinessReport.isPending}
            isLaunchReportLoading={d.launchReadinessReport.isFetching}
            launchReportUnavailable={d.launchReadinessReport.isError}
            isRefreshing={a.enrichScannerReadiness.isPending}
            isScannerLoading={d.workspaceScannerReadiness.isFetching}
            isShipConfidenceLoading={d.shipConfidence.isFetching}
            launchReport={d.launchReadinessReport.data ?? null}
            productId={product.id}
            readiness={d.readiness}
            readinessScore={s.readinessScore}
            readinessStatus={s.readinessStatus}
            scannerEvidenceCount={d.scannerEvidenceList.length}
            selectedMilestone={d.selectedMilestone}
            shipConfidence={d.shipConfidence.data}
            workspace={workspace}
            onGenerateLaunchReport={() => a.generateLaunchReadinessReport.mutate()}
            onRefresh={() => a.enrichScannerReadiness.mutate()}
          />
        )}
      </ReviewPage>
    );
  const review = d.milestoneList.find(m => m.status === 'SUBMITTED');
  return (
    <ReviewPage
      parent={l.home}
      back={workspace.name}
      title="Delivery"
      action={review && <Next href={l.accept(review.id)}>Review delivery</Next>}
    >
      <Split
        aside={
          <>
            <Row
              icon={<IconClipboardCheck />}
              title="Acceptance"
              hint="Check the criteria and decide"
              href={l.proof('acceptance')}
            />
            <Row
              icon={<IconFileCheck />}
              title="Proof"
              hint="Files and review evidence"
              href={l.proof('proof')}
            />
            <Row
              icon={<IconHistory />}
              title="Decisions"
              hint="Approvals and requests for changes"
              href={l.decisions}
            />
            <Row
              icon={<IconReport />}
              title="Readiness and reports"
              hint="Current risks and saved snapshots"
              href={l.proof('readiness')}
            />
            <Row
              icon={<IconPackage />}
              title="Handoff"
              hint="Operations, access and ongoing support"
              href={l.finish}
            />
          </>
        }
      >
        <Section title="Milestones" href={l.proof('steps')}>
          {d.milestoneList.slice(0, 4).map(m => (
            <StepRow key={m.id} item={m} w={w} />
          ))}
          {!d.milestoneList.length && !w.unavailable('milestones') && (
            <Typography>No milestones yet.</Typography>
          )}
        </Section>
        {w.manage && (
          <Button component={Link} href={l.proof('steps', { mode: 'create' })}>
            Add milestone
          </Button>
        )}
        <Row
          icon={<IconAlertCircle />}
          title="Findings"
          hint="Check fixes and compare results"
          href={l.findings}
        />
        <Row icon={<IconMessage />} title="Discussion" href={l.chat} />
      </Split>
    </ReviewPage>
  );
}
