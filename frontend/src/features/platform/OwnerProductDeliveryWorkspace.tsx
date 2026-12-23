'use client';
import { Alert, Button, LinearProgress, Stack } from '@mui/material';

import Delivery from './delivery/Delivery';
import Discussion from './delivery/Discussion';
import Findings from './delivery/Findings';
import Handoff from './delivery/Handoff';
import Home from './delivery/Home';
import People from './delivery/People';
import Services from './delivery/Services';
import { useDelivery } from './delivery/useDelivery';
import { errorMessageFromUnknown } from './platformTheme';
import { Back } from './technical/ReviewLayout';
import type { ProductProfile, ProjectWorkspace } from './types';

export default function OwnerProductDeliveryWorkspace({
  product,
  workspace,
}: {
  product: ProductProfile;
  workspace: ProjectWorkspace;
  listHref: string;
}) {
  const w = useDelivery(product, workspace);
  const { data, view, ui, actions, links } = w;
  const overview = view === 'overview';
  const screens = {
    overview: Home,
    services: Services,
    plan: Services,
    team: People,
    chat: Discussion,
    handoff: Handoff,
    proof: Delivery,
    milestones: Delivery,
  };
  const Screen = view === 'proof' && w.proofView === 'findings' ? Findings : screens[view];
  return (
    <Stack
      spacing={1.5}
      minWidth={0}
      sx={{ overflowWrap: 'anywhere', '& button,& a,& summary': { scrollMarginBottom: 115 } }}
    >
      {ui.governanceNotice && (
        <Alert severity="success" onClose={() => ui.setGovernanceNotice('')}>
          {ui.governanceNotice}
        </Alert>
      )}
      {actions.actionError && (
        <Alert severity="error">{errorMessageFromUnknown(actions.actionError)}</Alert>
      )}
      {data.attachmentOpenError && (
        <Alert severity="error" onClose={data.clearAttachmentOpenError}>
          {data.attachmentOpenError}
        </Alert>
      )}
      {!overview &&
        w.problems.map(issue => (
          <Alert
            severity="warning"
            key={issue.label}
            action={<Button onClick={issue.retry}>Retry</Button>}
          >
            {issue.label} unavailable.
          </Alert>
        ))}
      {!overview && w.loading ? (
        <>
          <Back href={links.home} label={workspace.name} />
          <LinearProgress aria-label="Loading workspace" />
        </>
      ) : (
        <Screen key={w.params.toString()} w={w} />
      )}
    </Stack>
  );
}
