'use client';

import { OwnerWorkspaceJourneyNav, type JourneyStepItem } from './OwnerWorkspaceJourneyNav';
import { PastelChip, appleColors } from './PlatformComponents';
import ScannerProofAttachPanel from './ScannerProofAttachPanel';
import ScannerProofAutomationPanel from './ScannerProofAutomationPanel';
import ScannerProofRunPanel from './ScannerProofRunPanel';
import ScannerProofSourcePanel from './ScannerProofSourcePanel';
import {
  ScannerProofAttachPanelProps,
  ScannerProofAutomationPanelProps,
  ScannerProofRunPanelProps,
  ScannerProofSourcePanelProps,
} from './scannerProofOperationsTypes';
import type { ScannerProofOperationView } from './scannerProofOperationModel';

interface OwnerScannerProofOperationsPanelProps
  extends ScannerProofSourcePanelProps,
    ScannerProofRunPanelProps,
    ScannerProofAttachPanelProps,
    ScannerProofAutomationPanelProps {
  operationView?: ScannerProofOperationView | null;
  onOpenOperationView?: (view: ScannerProofOperationView) => void;
}

const operationLabels: Record<ScannerProofOperationView, string> = {
  source: 'Connect source',
  run: 'Run checks',
  attach: 'Attach proof',
  fresh: 'Keep proof fresh',
};

export default function OwnerScannerProofOperationsPanel({
  operationView = null,
  onOpenOperationView = () => {},
  ...props
}: OwnerScannerProofOperationsPanelProps) {
  const activeRunLabel = props.activeScanRun
    ? 'Running'
    : props.hostedScanBlockedReason
      ? 'Needs setup'
      : 'Ready';
  const operationItems: JourneyStepItem<ScannerProofOperationView>[] = [
    {
      value: 'source',
      label: operationLabels.source,
      detail:
        'Choose the repository, live app URL, CI export, or external scanner source for this product.',
      accent: props.scannerSources.length ? appleColors.green : appleColors.amber,
      meta: (
        <PastelChip
          label={`${props.scannerSources.length} source${props.scannerSources.length === 1 ? '' : 's'}`}
          accent={props.scannerSources.length ? appleColors.green : appleColors.amber}
          bg={props.scannerSources.length ? '#e7f8ee' : '#fff4dc'}
        />
      ),
    },
    {
      value: 'run',
      label: operationLabels.run,
      detail:
        'Start a focused check or run the full repository, dependency, container, and live app suite.',
      accent: props.activeScanRun
        ? appleColors.purple
        : props.hostedScanBlockedReason
          ? appleColors.amber
          : appleColors.blue,
      meta: (
        <PastelChip
          label={activeRunLabel}
          accent={
            props.activeScanRun
              ? appleColors.purple
              : props.hostedScanBlockedReason
                ? appleColors.amber
                : appleColors.blue
          }
          bg={
            props.activeScanRun ? '#f1efff' : props.hostedScanBlockedReason ? '#fff4dc' : '#eaf3ff'
          }
        />
      ),
    },
    {
      value: 'attach',
      label: operationLabels.attach,
      detail: 'Paste CI output or import scanner results that already exist outside ProdUS.',
      accent: appleColors.purple,
      meta: (
        <PastelChip
          label={`${props.externalImportProviders.length} imports`}
          accent={appleColors.purple}
          bg="#f1efff"
        />
      ),
    },
    {
      value: 'fresh',
      label: operationLabels.fresh,
      detail:
        'Create a refresh schedule or CI template so proof stays current after product changes.',
      accent: props.scheduleBlockedReason ? appleColors.amber : appleColors.cyan,
      meta: (
        <PastelChip
          label={
            props.scheduleBlockedReason
              ? 'Needs source'
              : props.ciTemplate
                ? 'Template ready'
                : 'Optional'
          }
          accent={props.scheduleBlockedReason ? appleColors.amber : appleColors.cyan}
          bg={props.scheduleBlockedReason ? '#fff4dc' : '#e4f9fd'}
        />
      ),
    },
  ];

  const operationContent =
    operationView === 'source' ? (
      <ScannerProofSourcePanel {...props} />
    ) : operationView === 'run' ? (
      <ScannerProofRunPanel {...props} />
    ) : operationView === 'attach' ? (
      <ScannerProofAttachPanel {...props} />
    ) : operationView === 'fresh' ? (
      <ScannerProofAutomationPanel {...props} />
    ) : null;

  if (operationView) return operationContent;
  return (
    <OwnerWorkspaceJourneyNav
      label="Review settings"
      value={null}
      items={operationItems}
      maxColumns={2}
      onChange={onOpenOperationView}
    />
  );
}
