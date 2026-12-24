'use client';

import { Alert, Box, Button, Stack, Typography, LinearProgress } from '@mui/material';
import { IconBriefcase, IconListCheck, IconReportSearch } from '@tabler/icons-react';
import Link from 'next/link';

import { OpportunitySteps } from './opportunities/Plan';
import type { OwnerActionGroup } from './ownerWorkspaceDerivedState';
import { ServiceSteps } from './services/Detail';
import { available, serviceUrl } from './services/model';
import { ReviewPage, Next, Row, Focus } from './technical/ReviewLayout';
import { useReviewNotes } from './technical/useReviewNotes';
import { nextNote, openTasks, savedForLater, verified } from './technical/reviewNotes';
import { WorkPriority, LaunchLink } from './technical/PlanPriority';
import { NoteRow } from './technical/ReviewNote';
import { blocker, open, reviewsFor, statuses } from './technical/reviews';
import type { OwnerScannerProofSummary } from './OwnerWorkspaceScannerProofAction';
import type { OwnerLaunchStatus } from './ownerWorkspaceModel';
import { pathFor, type Fields } from './journey/journey';
import type { Step } from './journey/PlanEditor';
import useCodeAccess from './technical/useCodeAccess';
import type { ServiceModule } from './types';

type OwnerActionPlanPanelProps = {
  productId: string;
  proof: OwnerScannerProofSummary;
  launch: OwnerLaunchStatus;
  reviewsEnabled: boolean;
  modules: ServiceModule[];
  ownerActionGroups: OwnerActionGroup[];
  onOpenServicesRecommend: () => void;
};

export default function OwnerActionPlanPanel({
  productId,
  proof,
  launch,
  reviewsEnabled,
  modules,
  ownerActionGroups,
  onOpenServicesRecommend,
}: OwnerActionPlanPanelProps) {
  const links = reviewsFor(productId);
  const base = links.product;
  const { j, notes, loading, error, reload, partial } = useReviewNotes(productId, reviewsEnabled);
  const { first, options, reconnect } = useCodeAccess(productId, reviewsEnabled, true);
  const risks = (proof.currentRisks ?? []).filter(r => r.productProfileId === productId && open(r));
  const blockers = risks.filter(blocker);
  const blocked = blockers.length > 0 || launch.blockerCount > 0 || !!j?.releaseScope?.blockers;
  const pending = options.data?.recent.find(r => r.started && !r.archived && !r.outcome);
  const primary = !j?.closed ? nextNote(notes) : undefined;
  const other = notes.filter(
    n =>
      n !== primary && !savedForLater(n) && !verified(n) && (!n.tasks.length || openTasks(n).length)
  );
  const linkedKeys = new Set(notes.flatMap(n => n.tasks.map(t => t.key)));
  const standalone = j?.closed
    ? []
    : (j?.entries ?? [])
        .filter(e => e.kind === 'apply')
        .flatMap(e =>
          (e.data.steps as Step[])
            .map(s => ({ key: e.version + ':' + s.ref, title: s.title }))
            .filter(t => j?.outstanding?.includes(t.key) && !linkedKeys.has(t.key))
        );
  const normal = risks.filter(r => !blocker(r));
  const maintenance = normal.filter(
    r => r.sourceRuleId === 'large-source-file-v1' && !r.workspaceId
  );
  const latest = j?.entries.at(-1);
  const draft =
    latest?.kind === 'assistance' &&
    latest.data.task === 'journey-plan' &&
    latest.data.status === 'draft' &&
    !latest.data.needsReview &&
    !j?.closed &&
    !j?.optedOut &&
    j?.flags.assistance
      ? latest
      : undefined;
  const empty =
    !blocked &&
    !loading &&
    !error &&
    !partial &&
    !proof.loading &&
    !proof.unavailable &&
    !proof.review &&
    !proof.active &&
    !proof.completedChecks &&
    !proof.openFindings &&
    !risks.length &&
    !standalone.length &&
    !notes.length &&
    !options.data?.recent.length &&
    !draft;
  const noteUrl = (id: string) => links.note(id) + '&origin=plan';
  const riskUrl = (id: string) => links.finding(id) + '&origin=plan';
  const journey = pathFor(productId);
  return (
    <ReviewPage
      back="Product Details"
      parent={base}
      title="Action plan"
      sub={j?.name}
      action={
        !empty && (
          <Button component={Link} href={links.list() + '&origin=plan'}>
            All findings
          </Button>
        )
      }
    >
      {(loading || proof.loading) && <LinearProgress aria-label="Checking current work" />}
      {(error || partial || proof.unavailable) && (
        <Alert
          severity="warning"
          action={
            <Button onClick={() => (proof.unavailable ? window.location.reload() : void reload())}>
              Retry
            </Button>
          }
        >
          Some results are unavailable. Check again before deciding.
        </Alert>
      )}
      {blocked && (
        <Focus
          title={blockers[0]?.title ?? 'Review open launch blockers'}
          tone="error"
          kicker="Before launch"
        >
          {blockers[0]?.businessRisk && <Typography>{blockers[0].businessRisk}</Typography>}
          <Next
            href={blockers[0] ? riskUrl(blockers[0].id) : links.list('Blockers') + '&origin=plan'}
          >
            Review blocker
          </Next>
          {blockers.slice(1).map(r => (
            <Row key={r.id} title={r.title} href={riskUrl(r.id)} icon={<IconReportSearch />} />
          ))}
        </Focus>
      )}
      {(pending || proof.active || proof.review?.incomplete) && (
        <Alert
          severity="info"
          action={
            <Button component={Link} href={pending ? links.aiReport(pending.ref) : links.history}>
              View progress
            </Button>
          }
        >
          {pending || proof.active ? 'Review in progress.' : 'Review incomplete.'} Saved work stays
          open until verified.
        </Alert>
      )}
      {primary && <WorkPriority product={productId} note={primary} />}
      {standalone.map(t => (
        <Row
          key={t.key}
          icon={<IconListCheck />}
          title={t.title}
          hint="Check this task"
          href={journey + '?step=proof:' + t.key + '&from=plan'}
        />
      ))}
      {empty && (
        <Focus
          kicker="No agreed work yet"
          title={first ? 'Your repository is connected' : 'Start with a technical review'}
        >
          {first && (
            <Typography>
              {first.name} · {first.branch} · {first.revision.slice(0, 7)}
            </Typography>
          )}
          <Typography>
            {options.data?.admissionNote ||
              (reconnect
                ? 'Check your repository connection before starting a new review.'
                : 'Choose what to check. Nothing runs until you confirm.')}
          </Typography>
          <Next href={links.home}>See review options</Next>
          {j?.flags.drafts && (
            <Button component={Link} href={journey + (j.id ? '?step=fact:delivery' : '')}>
              Add a note
            </Button>
          )}
        </Focus>
      )}
      {j?.id && <LaunchLink j={j} from="plan" />}
      {other.length > 0 && (
        <Box>
          <Typography variant="h4">Other findings to review</Typography>
          {other.map(n => (
            <NoteRow key={n.id} note={n} href={noteUrl(n.id)} />
          ))}
        </Box>
      )}
      {normal
        .filter(r => !maintenance.includes(r))
        .map(r => (
          <Row
            key={r.id}
            title={r.title}
            icon={<IconReportSearch />}
            hint={[statuses[r.currentState], r.recommendedModule?.name].filter(Boolean).join(' · ')}
            href={riskUrl(r.id)}
          />
        ))}
      {maintenance.length > 0 && (
        <details>
          <summary>
            {maintenance.length} maintenance {maintenance.length === 1 ? 'note' : 'notes'} · Large
            files
          </summary>
          {maintenance.map(r => (
            <Row
              key={r.id}
              title={r.title}
              icon={<IconReportSearch />}
              href={riskUrl(r.id)}
              hint={statuses[r.currentState]}
            />
          ))}
        </details>
      )}
      {draft && (
        <Row
          icon={<IconListCheck />}
          title={String((draft.data.output as Fields)?.suggestedOutcome || 'Review draft')}
          hint="Draft only · Not assigned"
          href={journey + '?step=suggestion:' + draft.version + '&from=plan'}
        />
      )}
      <ServiceSteps productId={productId} />
      <OpportunitySteps productId={productId} />
      <Stack gap={0.4}>
        <Typography variant="h4">Review the priorities</Typography>
        <Row
          icon={<IconReportSearch size={20} />}
          title="Product assessment"
          href={base + '?tab=actions&view=diagnosis'}
        />
        <Row
          icon={<IconListCheck size={20} />}
          title="Findings and services"
          href={base + '?tab=actions&view=map'}
        />
        <Row
          icon={<IconBriefcase size={20} />}
          title="Services"
          href={serviceUrl(productId)}
          hint="Choose work or find a specialist"
        />
        <Row icon={<IconReportSearch />} title="Sharing and reports" href={base + '?tab=share'} />
        <Row
          icon={<IconListCheck />}
          title="Technical reviews"
          href={links.home}
          hint={
            proof.review?.label ??
            (proof.hasCompletedRun ? 'View saved results' : 'Review options and evidence')
          }
        />
        {j?.id && <Row icon={<IconListCheck />} title="Notes and decisions" href={journey} />}
      </Stack>
      {ownerActionGroups
        .filter(g => g.items.length > 0)
        .map(group => (
          <details key={group.label}>
            <summary>{group.label}</summary>
            <Stack key={group.label} gap={1.25}>
              <Typography variant="h4">{group.label}</Typography>
              {group.items.length ? (
                group.items.map((item, i) => {
                  const m = modules.find(s => available(s) && s.name === item.service);
                  return (
                    <Box key={i} sx={{ borderTop: 1, borderColor: 'divider', pt: 1.5 }}>
                      <Typography fontWeight={650}>{item.title}</Typography>
                      <Typography color="text.secondary" my={0.6}>
                        {item.detail}
                      </Typography>
                      {item.proof && (
                        <Typography color="text.secondary" variant="body2">
                          Source: {item.proof}
                        </Typography>
                      )}
                      <Typography fontWeight={550} mt={0.5}>
                        {item.action}
                      </Typography>
                      {m ? (
                        <Button
                          component={Link}
                          href={serviceUrl(productId, 'detail', {
                            serviceId: m.id,
                            source: 'actions',
                          })}
                        >
                          Review {m.name}
                        </Button>
                      ) : item.service ? (
                        <Button onClick={onOpenServicesRecommend}>Review services</Button>
                      ) : null}
                    </Box>
                  );
                })
              ) : (
                <Typography color="text.secondary">No actions here.</Typography>
              )}
            </Stack>
          </details>
        ))}
    </ReviewPage>
  );
}
