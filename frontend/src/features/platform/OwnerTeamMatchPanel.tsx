'use client';

import Link from 'next/link';
import { Button,Box, Stack, Typography } from '@mui/material';
import {
  PastelChip,
  SectionTitle,
  Surface,
  appleColors,
} from './PlatformComponents';
import OwnerTeamFallbackPicker from './OwnerTeamFallbackPicker';
import OwnerTeamRecommendationCard from './OwnerTeamRecommendationCard';
import type {
  ExpertProfile,
  ProductizationCartTalentItem,
  QuoteProposal,
  Team,
  TeamRecommendation,
  TeamShortlist,
} from './types';

interface OwnerTeamMatchPanelProps {
 productId?:string;
  recommendations: TeamRecommendation[];
  productProposals: QuoteProposal[];
  cartTalentItems: ProductizationCartTalentItem[];
  activeShortlists: TeamShortlist[];
  suggestedTeams: Team[];
  suggestedExperts: ExpertProfile[];
  hasServicePlan: boolean;
  isAddingTalent: boolean;
  isRemovingTalent: boolean;
  isShortlisting: boolean;
  isAcceptingProposal: boolean;
  onAddRecommendationTeam: (recommendation: TeamRecommendation) => void;
  onAddTeam: (team: Team) => void;
  onAddExpert: (expert: ExpertProfile) => void;
  onRemoveTalent: (itemId: string) => void;
  onRecordShortlist: (teamId: string, status: TeamShortlist['status']) => void;
  onAcceptProposal: (proposalId: string) => void;
}

export default function OwnerTeamMatchPanel({
 productId,
  recommendations,
  productProposals,
  cartTalentItems,
  activeShortlists,
  suggestedTeams,
  suggestedExperts,
  hasServicePlan,
  isAddingTalent,
  isRemovingTalent,
  isShortlisting,
  isAcceptingProposal,
  onAddRecommendationTeam,
  onAddTeam,
  onAddExpert,
  onRemoveTalent,
  onRecordShortlist,
  onAcceptProposal,
}: OwnerTeamMatchPanelProps) {

  return (
    <Surface>
      <SectionTitle title="Team matches" action={<PastelChip label={`${recommendations.length} matches`} accent={appleColors.cyan} bg="#e4f9fd" />} />

      {recommendations.length ? (
        <Stack spacing={1.25}>
          {recommendations.map((recommendation) => {
            const proposal = productProposals.find((item) => item.team.id === recommendation.team.id);
            const cartTeamItem = cartTalentItems.find((item) => item.team?.id === recommendation.team.id);
            const compared = activeShortlists.some((item) => item.team.id === recommendation.team.id && item.status === 'COMPARED');
            const shortlisted = activeShortlists.some((item) => item.team.id === recommendation.team.id);

            return (
              <Box key={recommendation.team.id}><Button component={Link} href={productId?'/products/'+productId+'?tab=services&view=profile&member=t:'+recommendation.team.id:'/teams/'+recommendation.team.id}>View profile</Button>
              <OwnerTeamRecommendationCard
                reviewHref={productId && proposal ? '/products/'+productId+'?tab=services&view=quotes#proposal-'+proposal.id : undefined}
                recommendation={recommendation}
                proposal={proposal}
                cartTeamItem={cartTeamItem}
                compared={compared}
                shortlisted={shortlisted}
                isAddingTalent={isAddingTalent}
                isRemovingTalent={isRemovingTalent}
                isShortlisting={isShortlisting}
                isAcceptingProposal={isAcceptingProposal}
                onAddRecommendationTeam={onAddRecommendationTeam}
                onRemoveTalent={onRemoveTalent}
                onRecordShortlist={onRecordShortlist}
                onAcceptProposal={onAcceptProposal}
              /></Box>
            );
          })}

        </Stack>
      ) : (
        <Stack spacing={1.5}>
          <Box sx={{ p: 1.5, border: '1px dashed', borderColor: appleColors.line, borderRadius: 1, bgcolor: '#fbfdff' }}>
            <Typography variant="body2" color="text.secondary" sx={{ lineHeight: 1.6 }}>
              {hasServicePlan ? 'No ranked team matches are available yet.' : 'Create a service plan to unlock ranked matches. You can still save teams or specialists to your draft now.'}
            </Typography>
          </Box>
          <OwnerTeamFallbackPicker
            suggestedTeams={suggestedTeams}
            suggestedExperts={suggestedExperts}
            cartTalentItems={cartTalentItems}
            isAddingTalent={isAddingTalent}
            isRemovingTalent={isRemovingTalent}
            onAddTeam={onAddTeam}
            onAddExpert={onAddExpert}
            onRemoveTalent={onRemoveTalent}
          />
        </Stack>
      )}
    </Surface>
  );
}
