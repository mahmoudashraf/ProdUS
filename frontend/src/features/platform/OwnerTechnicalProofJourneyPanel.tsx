'use client';

import { type ComponentProps } from 'react';
import { Box, Stack, Button, Typography } from '@mui/material';
import Link from 'next/link';
import { ReviewPage, Row, Split, Next } from './technical/ReviewLayout';
import { purpose } from './technical/purposes';
import { reviewsFor, when } from './technical/reviews';
import { IconClipboardCheck, IconBriefcase, IconArchive, IconSettings } from '@tabler/icons-react';
import OwnerScannerProofCompanionPanel from './OwnerScannerProofCompanionPanel';
import OwnerScannerProofOperationsPanel from './OwnerScannerProofOperationsPanel';

import ScannerCoverageGrid from './ScannerCoverageGrid';
import ScannerFixPathPanel from './ScannerFixPathPanel';
import ScannerProofRunway from './ScannerProofRunway';
import StudioAssistantCard from './StudioAssistantCard';
import type { TechnicalProofView } from './ownerTechnicalProofJourneyModel';

type ScannerRunwayProps = ComponentProps<typeof ScannerProofRunway>;
type ScannerCoverageProps = ComponentProps<typeof ScannerCoverageGrid>;
type ScannerFixPathProps = ComponentProps<typeof ScannerFixPathPanel>;
type AssistantProps = ComponentProps<typeof StudioAssistantCard>;
type ScannerOperationsProps = ComponentProps<typeof OwnerScannerProofOperationsPanel>;
type ScannerCompanionProps = ComponentProps<typeof OwnerScannerProofCompanionPanel>;

export interface OwnerTechnicalProofProps {
  runway: ScannerRunwayProps;
  coverage: ScannerCoverageProps;
  fixPath: ScannerFixPathProps;
  assistant: AssistantProps;
  operations: ScannerOperationsProps;
  companion: ScannerCompanionProps;
}

export default function OwnerTechnicalProofJourneyPanel({
  technical,
  view,
  detailOpen,
}: {
  technical: OwnerTechnicalProofProps;
  view: TechnicalProofView;
  detailOpen: boolean;
}) {
  const product = technical.operations.selectedProduct;
  if (!product) return null;
  const links = reviewsFor(product.id);
  if (!detailOpen)
    return (
      <ReviewPage title="Review tools" parent={links.home} back="Technical reviews">
        <Box>
          <Row
            href={links.settings}
            icon={<IconSettings />}
            title="Review settings"
            hint="Sources, reports, checks and schedules"
          />
          <Row
            href={links.coverage}
            icon={<IconClipboardCheck />}
            title="Check coverage"
            hint="See which checks completed"
          />
          <Row
            href={links.mapping}
            icon={<IconBriefcase />}
            title="Service recommendations"
            hint="Review the full set of suggested services and past decisions"
          />
          <Row href={links.tools + '&proof=stored'} icon={<IconArchive />} title="Saved evidence" />
        </Box>
      </ReviewPage>
    );
  const op = view === 'run' ? technical.operations.operationView : null;
  const title = op
    ? {
        run: 'New review',
        source: 'Connect a source',
        attach: 'Import a report',
        fresh: 'Schedules & updates',
      }[op]
    : {
        run: 'Review settings',
        result: 'Check coverage',
        fix: 'Service recommendations',
        stored: 'Saved evidence',
      }[view];
  const settings = op && op !== 'run';
  return (
    <ReviewPage
      title={title}
      parent={settings ? links.settings : links.home}
      back={settings ? 'Review settings' : 'Technical reviews'}
      action={
        view === 'run' && !op ? (
          <Button component={Link} href={links.tools}>
            All review tools
          </Button>
        ) : op === 'run' && technical.companion.scannerSummary?.ownerReviewEnabled ? (
          <Button component={Link} href={links.ai}>
            Code & AI reviews
          </Button>
        ) : null
      }
    >
      {view === 'run' && (
        <Stack spacing={2}>
          <OwnerScannerProofOperationsPanel {...technical.operations} />
          {!op && (
            <details>
              <summary>Review readiness</summary>
              <ScannerProofRunway {...technical.runway} />
            </details>
          )}
        </Stack>
      )}

      {view === 'result' && (
        <Stack spacing={2}>
          <Coverage technical={technical} />
        </Stack>
      )}

      {view === 'fix' && (
        <Stack spacing={2}>
          <ScannerFixPathPanel {...technical.fixPath} />
          <Box>
            <StudioAssistantCard {...technical.assistant} />
          </Box>
          <OwnerScannerProofCompanionPanel {...technical.companion} view="decisions" />
        </Stack>
      )}

      {view === 'stored' && (
        <OwnerScannerProofCompanionPanel {...technical.companion} view="stored" />
      )}
    </ReviewPage>
  );
}
function Coverage({ technical }: { technical: OwnerTechnicalProofProps }) {
  const summary = technical.companion.scannerSummary;
  if (!summary) return null;
  const links = reviewsFor(summary.product.id);
  const latest = summary.recentRuns[0];
  const finished = latest?.toolRuns.filter(t => t.status === 'COMPLETED') || [];
  const missed = latest?.toolRuns.filter(t => t.status !== 'COMPLETED') || [];
  const source = summary.sources.find(s => s.id === latest?.scanSourceId);
  return (
    <>
      <Split
        aside={
          <>
            <Typography component="h2" variant="h4">
              Review scope
            </Typography>
            <Typography>{source?.displayName || summary.product.name}</Typography>
            <Typography variant="body2" color="text.secondary">
              {latest
                ? [
                    latest.branchRef,
                    latest.containerImageRef,
                    latest.runtimeTargetUrl,
                    when(latest.completedAt || latest.createdAt),
                  ]
                    .filter(Boolean)
                    .join(' · ')
                : 'No checks recorded yet.'}
            </Typography>
            <Typography>
              Only the checks listed as complete contribute evidence for this run.
            </Typography>
            <Button component={Link} href={links.setup}>
              Choose checks
            </Button>
            <Button component={Link} href={links.evidence}>
              Evidence library
            </Button>
          </>
        }
      >
        <Typography component="h2" variant="h4">
          Latest completed checks
        </Typography>
        <Box>
          {finished.length ? (
            finished.map(t => (
              <Row
                key={t.id}
                icon={<IconClipboardCheck />}
                href={links.run(latest!.id)}
                title={purpose[t.toolKey || ''] || t.toolName}
                hint={t.toolName + ' · ' + t.normalizedCount + ' results'}
              />
            ))
          ) : (
            <Typography>No completed checks in this review.</Typography>
          )}
        </Box>
        {missed.length > 0 && (
          <>
            <Typography component="h2" variant="h4">
              Not completed
            </Typography>
            <Box>
              {missed.map(t => (
                <Row
                  key={t.id}
                  href={links.run(latest!.id)}
                  icon={<IconSettings />}
                  title={t.toolName}
                  hint={t.errorSummary || t.status.toLowerCase()}
                />
              ))}
            </Box>
          </>
        )}
        <Next href={links.list()}>View all findings</Next>
      </Split>
      {!!technical.coverage.tools.length && (
        <details>
          <summary>All scanner results and coverage gaps</summary>
          <ScannerCoverageGrid {...technical.coverage} />
        </details>
      )}
      <details>
        <summary>Manage sources, imports, schedules and repeat runs</summary>
        <OwnerScannerProofCompanionPanel {...technical.companion} view="result" />
      </details>
    </>
  );
}
