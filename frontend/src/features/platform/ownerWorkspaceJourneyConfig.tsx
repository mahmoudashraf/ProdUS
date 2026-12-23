'use client';
import { demoCapabilities } from '@/config/demoCapabilities';

import { type JourneyStepItem } from './OwnerWorkspaceJourneyNav';
import { PastelChip, appleColors } from './PlatformComponents';
import { WorkspaceTab } from './ownerWorkspaceModel';

export type OverviewJourneyView = 'decision' | 'profile' | 'progress' | 'refresh' | 'refresh-review';
export type WorkspacesJourneyView = 'list';
export type ActionJourneyView = 'plan' | 'diagnosis' | 'map';
export type FindingsJourneyView = 'risks' | 'evidence' | 'technical' | 'review' | 'history' | 'groups';
export const serviceViews = ['recommend','browse','plan','team','detail','solo','request','draft','matches','advice','quotes','scope','profile','saved','suggested'] as const;
export type ServicesJourneyView = typeof serviceViews[number];
export const aiViews = ['opportunities','details','refresh','refresh-review','loomai','opportunity','history','advice','plan','help','manual','saved'] as const;
export type AiJourneyView = typeof aiViews[number];
export const shareViews = ['create','links','preview','review','settings','report','reports','history','decision','details','revoke','recipient','ready','generate'] as const;
export type ShareJourneyView = typeof shareViews[number];

export const workspaceViewValues: Record<WorkspaceTab, string[]> = {
  overview: ['decision', 'profile', 'progress', 'refresh', 'refresh-review'],
  workspaces: ['list'],
  actions: ['plan', 'diagnosis', 'map'],
  findings: ['risks', 'evidence', 'technical', 'review', 'history', 'groups'],
  services: [...serviceViews],
  ai: [...aiViews],
  share: [...shareViews],
};

interface OwnerWorkspaceJourneyConfigInput {
  launchStatus: {
    accent: string;
    confidence: string;
    blockerCount: number;
  };
  hasLaunchReadinessReport: boolean;
  latestDiagnosisFindingCount?: number | undefined;
  topOwnerRiskCount: number;
  storedProofCount: number;
  scannerFindingCount: number;
  scannerOpenFindingCount: number;
  serviceFamilyCount: number;
  hasSelectedPackage: boolean;
  teamMatchCount: number;
  shareLinkCount?: number | undefined;
}

export interface OwnerWorkspaceJourneyGroups {
  overviewJourneyItems: JourneyStepItem<OverviewJourneyView>[];
  workspacesJourneyItems: JourneyStepItem<WorkspacesJourneyView>[];
  actionJourneyItems: JourneyStepItem<ActionJourneyView>[];
  findingsJourneyItems: JourneyStepItem<FindingsJourneyView>[];
  servicesJourneyItems: JourneyStepItem<ServicesJourneyView>[];
  aiJourneyItems: JourneyStepItem<AiJourneyView>[];
  shareJourneyItems: JourneyStepItem<ShareJourneyView>[];
}

export const buildOwnerWorkspaceJourneyItems = ({
  launchStatus,
  hasLaunchReadinessReport,
  latestDiagnosisFindingCount,
  topOwnerRiskCount,
  storedProofCount,
  scannerFindingCount,
  scannerOpenFindingCount,
  serviceFamilyCount,
  hasSelectedPackage,
  teamMatchCount,
  shareLinkCount = 0,
}: OwnerWorkspaceJourneyConfigInput): OwnerWorkspaceJourneyGroups => ({
  overviewJourneyItems: [
    {
      value: 'decision',
      label: 'Decision',
      detail: 'Verdict, blockers, top actions, proof summary.',
      accent: launchStatus.accent,
      meta: <PastelChip label={launchStatus.confidence} accent={launchStatus.accent} bg={`${launchStatus.accent}12`} />,
    },
    {
      value: 'profile',
      label: demoCapabilities.profileEditing ? 'Edit profile' : 'Product profile',
      detail: 'Update name, stage, links, stack, summary, and risk notes directly at any point in the product lifecycle.',
      accent: appleColors.purple,
      meta: <PastelChip label="Manual" accent={appleColors.purple} bg="#f1efff" />,
    },
    {
      value: 'refresh',
      label: demoCapabilities.productAnalysis ? 'Refresh brief' : 'Product profile',
      detail: 'Rerun AI analysis, review suggested profile updates, and save only owner-approved fields.',
      accent: appleColors.blue,
      meta: <PastelChip label="Owner chooses" accent={appleColors.blue} bg="#e8f2ff" />,
    },
    {
      value: 'refresh-review',
      label: 'Review AI result',
      detail: 'Choose which suggested product profile fields should be saved.',
      accent: appleColors.cyan,
      meta: <PastelChip label="No auto-save" accent={appleColors.cyan} bg="#e4f9fd" />,
    },
    {
      value: 'progress',
      label: 'Progress',
      detail: 'Confidence history and the shareable readiness report.',
      accent: appleColors.cyan,
      meta: <PastelChip label={hasLaunchReadinessReport ? 'Report ready' : 'Report'} accent={appleColors.cyan} bg="#e4f9fd" />,
    },
  ],
  workspacesJourneyItems: [
    {
      value: 'list',
      label: 'Workspace',
      detail: 'Active product work rooms for planning, fixes, proof, people, and handoff.',
      accent: appleColors.green,
      meta: <PastelChip label="Work field" accent={appleColors.green} bg="#e7f8ee" />,
    },
  ],
  actionJourneyItems: [
    {
      value: 'plan',
      label: 'Plan work',
      detail: 'Choose what to do now, what to schedule next, and what to watch after launch.',
      accent: appleColors.purple,
      meta: <PastelChip label={`${launchStatus.blockerCount} blockers`} accent={launchStatus.blockerCount ? appleColors.red : appleColors.green} bg={launchStatus.blockerCount ? '#fff1f2' : '#e7f8ee'} />,
    },
    {
      value: 'diagnosis',
      label: 'Saved diagnosis',
      detail: 'Review mapped rough edges, proof needs, services, and AI explanation.',
      accent: appleColors.blue,
      meta: <PastelChip label={latestDiagnosisFindingCount !== undefined ? `${latestDiagnosisFindingCount} findings` : 'Not run'} accent={latestDiagnosisFindingCount !== undefined ? appleColors.amber : appleColors.blue} />,
    },
    {
      value: 'map',
      label: 'Map rough edges',
      detail: 'Update the launch goal, known gaps, and repo or app signals.',
      accent: appleColors.cyan,
      meta: <PastelChip label="Owner input" accent={appleColors.cyan} bg="#e4f9fd" />,
    },
  ],
  findingsJourneyItems: [
    {
      value: 'risks',
      label: 'Findings',
      detail: 'Plain-language blockers and improvements from scanner results.',
      accent: appleColors.amber,
      meta: <PastelChip label={`${topOwnerRiskCount} risks`} accent={topOwnerRiskCount ? appleColors.amber : appleColors.green} bg={topOwnerRiskCount ? '#fff4dc' : '#e7f8ee'} />,
    },
    {
      value: 'evidence',
      label: 'Proof library',
      detail: 'Authorized sources, stored evidence, exports, and repo readout.',
      accent: appleColors.cyan,
      meta: <PastelChip label={`${storedProofCount} proof`} accent={appleColors.cyan} bg="#e4f9fd" />,
    },
    {
      value: 'technical',
      label: 'Run scanners',
      detail: 'Run checks, review scanner suite status, map fixes, and rerun scans.',
      accent: appleColors.green,
      meta: <PastelChip label={`${scannerFindingCount} findings`} accent={scannerOpenFindingCount ? appleColors.amber : appleColors.green} bg={scannerOpenFindingCount ? '#fff4dc' : '#e7f8ee'} />,
    },
    {
      value: 'review',
      label: 'Technical review',
      detail: 'Review your code, revisit a report or get a second opinion on saved findings.',
      accent: appleColors.blue,
    },
  ],
  servicesJourneyItems: [
    {
      value: 'recommend',
      label: 'Recommended service',
      detail: 'Compare relevant services and your current plan.',
      accent: appleColors.purple,
      meta: <PastelChip label={`${serviceFamilyCount} families`} accent={appleColors.purple} />,
    },
    {
      value: 'browse',
      label: 'Browse services',
      detail: 'Choose services for your product or ask for help matching them to findings.',
      accent: appleColors.cyan,
      meta: <PastelChip label="Optional depth" accent={appleColors.cyan} bg="#e4f9fd" />,
    },
    {
      value: 'plan',
      label: 'Plan work',
      detail: 'Turn selected services and risks into a practical workspace plan.',
      accent: appleColors.blue,
      meta: <PastelChip label={hasSelectedPackage ? 'Plan exists' : 'Draft'} accent={hasSelectedPackage ? appleColors.green : appleColors.amber} bg={hasSelectedPackage ? '#e7f8ee' : '#fff4dc'} />,
    },
    {
      value: 'team',
      label: 'Team',
      detail: 'Compare teams and experts who can handle the selected workspace work.',
      accent: appleColors.cyan,
      meta: <PastelChip label={`${teamMatchCount} matches`} accent={appleColors.cyan} bg="#e4f9fd" />,
    },
  ],
  aiJourneyItems: [
    {
      value: 'opportunities',
      label: 'Saved opportunities',
      detail: 'See the accepted AI opportunities and the LoomAI fit summary.',
      accent: appleColors.purple,
      meta: <PastelChip label="Accepted context" accent={appleColors.purple} bg="#f1efff" />,
    },
    {
      value: 'details',
      label: 'Opportunity details',
      detail: 'Review LoomAI fit, services, technical checks, and next owner steps.',
      accent: appleColors.cyan,
      meta: <PastelChip label="Product context" accent={appleColors.cyan} bg="#e4f9fd" />,
    },
    {
      value: 'refresh',
      label: 'Refresh analysis',
      detail: 'Add context and files, then rerun AI for product opportunities and LoomAI fit.',
      accent: appleColors.blue,
      meta: <PastelChip label="Owner approves" accent={appleColors.blue} bg="#e8f2ff" />,
    },
    {
      value: 'refresh-review',
      label: 'Review AI result',
      detail: 'Choose which opportunities, services, checks, and owner steps should be saved.',
      accent: appleColors.green,
      meta: <PastelChip label="No auto-save" accent={appleColors.green} bg="#e7f8ee" />,
    },
  ],
  shareJourneyItems: [
    {
      value: 'create',
      label: 'Create link',
      detail: 'Choose audience, safe sections, expiry, and viewer action.',
      accent: appleColors.purple,
      meta: <PastelChip label="Safe setup" accent={appleColors.purple} bg="#f1efff" />,
    },
    {
      value: 'links',
      label: 'Manage links',
      detail: 'Review, copy, preview, and revoke controlled product links.',
      accent: appleColors.blue,
      meta: <PastelChip label={`${shareLinkCount} links`} accent={shareLinkCount ? appleColors.green : appleColors.purple} bg={shareLinkCount ? '#e7f8ee' : '#f1efff'} />,
    },
    {
      value: 'preview',
      label: 'Public preview',
      detail: 'See what anonymous viewers can understand before private proof stays locked.',
      accent: appleColors.cyan,
      meta: <PastelChip label="Safe defaults" accent={appleColors.cyan} bg="#e4f9fd" />,
    },
  ],
});
