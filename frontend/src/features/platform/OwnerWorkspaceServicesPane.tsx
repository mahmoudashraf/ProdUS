'use client';

import { Alert, Stack } from '@mui/material';
import type { ComponentProps } from 'react';

import OwnerServicePlanPanel from './OwnerServicePlanPanel';
import OwnerServicesRecommendationPanel from './OwnerServicesRecommendationPanel';
import OwnerTeamMatchPanel from './OwnerTeamMatchPanel';
import type { ServicesJourneyView } from './ownerWorkspaceJourneyConfig';
import Detail, { fromDetail } from './services/Detail';
import { Explore } from './services/Explore';
import People from './services/People';
import Quotes from './services/Quotes';
import { useServices, type ServiceContext } from './services/useServices';
import { Draft, Brief, Plans } from './services/Work';
import WorkspaceScope from './services/WorkspaceScope';
import { Back } from './technical/ReviewLayout';

type ServiceRecommendationProps = ComponentProps<typeof OwnerServicesRecommendationPanel>;
type ServicePlanProps = ComponentProps<typeof OwnerServicePlanPanel>;
type TeamMatchProps = ComponentProps<typeof OwnerTeamMatchPanel>;

export type OwnerWorkspaceServicesPaneProps = {
  context: ServiceContext;
  view: ServicesJourneyView;
  detailOpen: boolean;
  recommend: ServiceRecommendationProps;
  plan: ServicePlanProps;
  team: TeamMatchProps;
};

export default function OwnerWorkspaceServicesPane(props: OwnerWorkspaceServicesPaneProps) {
  if (!props.recommend.product)
    return props.plan.showProductCreation ? <OwnerServicePlanPanel {...props.plan} /> : null;
  return <Journey key={props.recommend.product.id} {...props} />;
}
function Journey(props: OwnerWorkspaceServicesPaneProps) {
  const f = useServices(props);
  function page() {
    switch (f.view) {
      case 'detail':
      case 'solo':
        return <Detail f={f} />;
      case 'draft':
        return <Draft f={f} />;
      case 'request':
        return <Brief f={f} />;
      case 'scope':
        return <WorkspaceScope f={f} />;
      case 'plan':
        return <Plans f={f} />;
      case 'team':
      case 'profile':
        return <People f={f} />;
      case 'quotes':
        return <Quotes f={f} />;
      case 'matches':
        return (
          <>
            <Back label="Specialists and teams" href={f.url('team')} />
            <OwnerTeamMatchPanel
              {...f.team}
              isAddingTalent={!f.cart || f.team.isAddingTalent}
              productId={f.id}
            />
          </>
        );
      case 'advice':
        return (
          <>
            <Back label={fromDetail(f).back} href={fromDetail(f).parent} />
            <OwnerServicesRecommendationPanel
              {...f.recommend}
              chosen={f.item}
              recommendedServices={[
                ...f.picks.map(p => p.service),
                ...f.recommend.recommendedServices,
              ]}
            />
          </>
        );
      default:
        return <Explore f={f} />;
    }
  }
  return (
    <Stack spacing={1.25} minWidth={0}>
      {f.context.notice && (
        <Alert severity="success" onClose={f.context.resetNotice}>
          {f.context.notice}
        </Alert>
      )}
      {page()}
    </Stack>
  );
}
