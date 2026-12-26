'use client';

import OwnerProductAiOpportunityPanel from './OwnerProductAiOpportunityPanel';
import type { AiJourneyView } from './ownerWorkspaceJourneyConfig';
import type { WorkspaceTab } from './ownerWorkspaceModel';
import type { ProductProfile, ServiceModule } from './types';

export default function OwnerWorkspaceAiArea({
  selectedProduct,
  modules,
  view,
  workspaceTab,
}: {
  selectedProduct: ProductProfile | undefined;
  modules: ServiceModule[];
  view: AiJourneyView;
  workspaceTab: WorkspaceTab;
}) {
  if (!selectedProduct || workspaceTab !== 'ai') return null;
  return (
    <OwnerProductAiOpportunityPanel
      key={selectedProduct.id}
      product={selectedProduct}
      view={view}
      modules={modules}
    />
  );
}
