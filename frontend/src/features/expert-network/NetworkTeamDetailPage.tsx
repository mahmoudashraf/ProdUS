'use client';
import { Stack, Typography, Box } from '@mui/material';
import { useQuery } from '@tanstack/react-query';
import { useParams } from 'next/navigation';

import useAuth from '@/hooks/useAuth';

import { formatLabel } from '../platform/PlatformComponents';

import { networkApi } from './api';
import { Join, useProfileParent } from './NetworkProfileCards';
import { PersonAvatar } from './NetworkSharedPanels';
import { Screen, State, Note } from './NetworkUI';
import NewMessage from './NewMessage';
export function NetworkTeamDetailPage() {
  const id = String(useParams()?.id || '');
  const { user } = useAuth();
  const team = useQuery({
    queryKey: ['network', 'team', id],
    queryFn: () => networkApi.team(encodeURIComponent(id)),
    retry: false,
  });
  const p = team.data;
  return (
    <Screen title={p?.name || 'Team'} {...useProfileParent()}>
      <State query={team} label="this team">
        {p && (
          <>
            {p.coverPhotoUrl && (
              <Box
                component="img"
                src={p.coverPhotoUrl}
                alt=""
                sx={{ maxHeight: 180, objectFit: 'cover', borderRadius: 1 }}
              />
            )}
            <Stack direction="row" gap={2} alignItems="center">
              <PersonAvatar name={p.name} src={p.profilePhotoUrl} square />
              <Box>
                <Typography variant="h4">{p.headline || p.description}</Typography>
                <Typography color="text.secondary">
                  {[formatLabel(p.verificationStatus), p.typicalProjectSize, p.timezone]
                    .filter(Boolean)
                    .join(' · ')}
                </Typography>
              </Box>
            </Stack>
            {p.bio && <Note title="Team focus">{p.bio}</Note>}
            {p.capabilitiesSummary && <Note title="Services">{p.capabilitiesSummary}</Note>}
            {p.websiteUrl && /^https?:\/\//i.test(p.websiteUrl) && (
              <a target="_blank" href={p.websiteUrl} rel="noopener noreferrer">
                Website
              </a>
            )}
            {p.manager?.id !== user?.id && (
              <NewMessage
                key={id}
                target={{
                  scopeType: 'TEAM_PROFILE',
                  scopeId: id,
                  title: 'Conversation with ' + p.name,
                }}
              />
            )}
            <Join key={id + 'join'} team={p} />
          </>
        )}
      </State>
    </Screen>
  );
}
