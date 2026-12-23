'use client';
import { Stack, Typography, Box } from '@mui/material';
import { useQuery } from '@tanstack/react-query';
import { useParams } from 'next/navigation';

import useAuth from '@/hooks/useAuth';

import { formatLabel } from '../platform/PlatformComponents';

import { networkApi } from './api';
import { Invite, useProfileParent } from './NetworkProfileCards';
import { PersonAvatar } from './NetworkSharedPanels';
import { Screen, Note, State } from './NetworkUI';
import NewMessage from './NewMessage';

export function NetworkExpertDetailPage() {
  const id = String(useParams()?.id || '');
  const { user } = useAuth();
  const expert = useQuery({
    queryKey: ['network', 'expert', id],
    queryFn: () => networkApi.expert(encodeURIComponent(id)),
    retry: false,
  });
  const p = expert.data;
  return (
    <Screen title={p?.displayName || 'Specialist'} {...useProfileParent()}>
      <State query={expert} label="this profile">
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
              <PersonAvatar name={p.displayName} src={p.profilePhotoUrl} />
              <Box>
                <Typography variant="h4">{p.headline}</Typography>
                <Typography color="text.secondary">
                  {[formatLabel(p.availability), p.location, p.timezone]
                    .filter(Boolean)
                    .join(' · ')}
                </Typography>
              </Box>
            </Stack>
            {p.bio && <Note title="About">{p.bio}</Note>}
            {p.skills && <Note title="Services and skills">{p.skills}</Note>}
            {p.preferredProjectSize && <Note title="Typical work">{p.preferredProjectSize}</Note>}
            {[p.websiteUrl, p.portfolioUrl].map((url, i) =>
              url && /^https?:\/\//i.test(url) ? (
                <a
                  key={i ? 'portfolio' : 'website'}
                  rel="noopener noreferrer"
                  target="_blank"
                  href={url}
                >
                  {i ? 'Portfolio' : 'Website'}
                </a>
              ) : null
            )}
            {p.user?.id !== user?.id && (
              <NewMessage
                key={id}
                target={{
                  scopeType: 'EXPERT_PROFILE',
                  scopeId: id,
                  targetUserId: p.user?.id,
                  title: 'Conversation with ' + p.displayName,
                }}
              />
            )}
            <Invite key={id + 'invite'} expert={p} />
          </>
        )}
      </State>
    </Screen>
  );
}
