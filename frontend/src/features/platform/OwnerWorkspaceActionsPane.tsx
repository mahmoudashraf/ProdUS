'use client';

import type { ComponentProps } from 'react';
import OwnerActionPlanPanel from './OwnerActionPlanPanel';
import OwnerProductDiagnosisPanel from './OwnerProductDiagnosisPanel';
import {Back} from './technical/ReviewLayout';
import type { ActionJourneyView } from './ownerWorkspaceJourneyConfig';

type ActionPlanProps = ComponentProps<typeof OwnerActionPlanPanel>;
type DiagnosisProps = Omit<ComponentProps<typeof OwnerProductDiagnosisPanel>, 'mode'>;

interface OwnerWorkspaceActionsPaneProps {
  view: ActionJourneyView;
  detailOpen: boolean;
  actionPlan: ActionPlanProps;
  diagnosis: DiagnosisProps;
}

export default function OwnerWorkspaceActionsPane({
  view,
  detailOpen,
  actionPlan,
  diagnosis,
}: OwnerWorkspaceActionsPaneProps) {
  if (!detailOpen) return null;

  if (view === 'map'||view==='diagnosis') return <>
    <Back label="Action Plan" href={'/products/'+actionPlan.productId+'?tab=actions&view=plan'}/>
    <OwnerProductDiagnosisPanel {...diagnosis} mode={view==='map'?'map':'summary'}/>
  </>;

  return <OwnerActionPlanPanel {...actionPlan} />;
}
