'use client';
import { Alert, Box, Avatar, Button, Stack, Typography } from '@mui/material';
import {
  IconBuildingCommunity,
  IconClock,
  IconCompass,
  IconHash,
  IconMail,
  IconSpeakerphone,
  IconUserCircle,
} from '@tabler/icons-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';

import useAuth from '@/hooks/useAuth';

import { RequestRows } from '../platform/journey/Inbox';
import { money } from '../platform/journey/journey';
import { formatLabel } from '../platform/PlatformComponents';

import { networkApi } from './api';
import { dueDate, requestTitle, needsReply, unread } from './networkModel';
import { displayName, initials } from './networkPresentation';
import { Screen, Section, Focus, Next, Row, Empty, State, Split, root } from './NetworkUI';
import { TeamHome } from './TeamHome';
import { useRequests, useThreads } from './useNetwork';
import { Assignments } from './Work';

export function NetworkDashboardPage() {
  const team = useSearchParams()?.get('team');
  return team ? <TeamHome key={team} id={team} /> : <PersonalHome />;
}
function PersonalHome() {
  const client = useQueryClient();
  const { user } = useAuth();
  const home = useQuery({
    queryKey: ['network', 'home', user?.id],
    queryFn: networkApi.home,
    retry: false,
  });
  const { flags, enabled, inbox } = useRequests();
  const messages = useThreads();
  const profile = home.data?.expertProfile;
  const availability = useMutation({
    mutationFn: () =>
      networkApi.updateExpertProfile({
        ...profile,
        availability: profile?.availability === 'AVAILABLE' ? 'LIMITED' : 'AVAILABLE',
      }),
    onSuccess: () => client.invalidateQueries({ queryKey: ['network'] }),
  });
  const rows = enabled && !inbox.isError ? inbox.data || [] : [];
  const waiting = rows.filter(b => !needsReply(b));
  const [first, ...more] = rows
    .filter(needsReply)
    .sort((a, b) =>
      (a.state === 'agreed' ? a.quote?.due || a.brief.due : a.brief.due).localeCompare(
        b.state === 'agreed' ? b.quote?.due || b.brief.due : b.brief.due
      )
    );
  const requests = root + '/requests';
  const name = profile?.displayName || user?.firstName || displayName(user?.email);
  const setup =
    home.isSuccess && !profile?.skills && !profile?.headline && user?.role !== 'PRODUCT_OWNER';
  return (
    <Screen
      title={'Welcome, ' + name.split(' ')[0]}
      parent=""
      wide
      action={
        <Button
          component={Link}
          href={root + '/team-profile'}
          startIcon={<IconBuildingCommunity size={18} />}
          sx={{ color: 'text.secondary' }}
        >
          Choose team
        </Button>
      }
    >
      <Split
        aside={
          <>
            <Section title="Recent messages" href={root + '/messages'}>
              <State query={messages} label="conversations">
                {messages.data?.slice(0, 3).map(t => {
                  const other = t.participants.find(p => p.user?.id !== user?.id)?.user;
                  const label = other ? displayName(other.email) : t.title;
                  return (
                    <Row
                      key={t.id}
                      icon={
                        <Avatar
                          sx={{ bgcolor: 'action.hover', color: 'text.primary', fontSize: 14 }}
                        >
                          {initials(label)}
                        </Avatar>
                      }
                      title={label}
                      hint={t.title === label ? formatLabel(t.scopeType) : t.title}
                      before={
                        unread(t, user?.id) && (
                          <Typography
                            component="span"
                            color="success.dark"
                            fontSize={12}
                            fontWeight={700}
                          >
                            Unread
                          </Typography>
                        )
                      }
                      href={root + '/messages?thread=' + t.id}
                    />
                  );
                })}
                {!messages.data?.length && <Empty>No messages yet.</Empty>}
              </State>
            </Section>
            <Section title="Your network">
              <State query={home} label="network">
                {home.data?.myTeams.slice(0, 3).map(t => (
                  <Row
                    icon={<IconBuildingCommunity />}
                    key={t.id}
                    title={t.name}
                    hint={t.manager?.id === user?.id ? 'Team lead' : 'Member'}
                    href={root + '?team=' + t.id}
                  />
                ))}
                <Row
                  icon={<IconSpeakerphone />}
                  title="Team openings"
                  hint={home.data?.formationPosts[0]?.title}
                  href={root + '/formation'}
                />
                <Row
                  icon={<IconHash />}
                  title="Channels"
                  hint={home.data?.channels
                    .slice(0, 2)
                    .map(c => c.name)
                    .join(' · ')}
                  href={root + '/channels'}
                />
              </State>
            </Section>
            {profile && user?.role !== 'PRODUCT_OWNER' && (
              <Section title="Availability" href={root + '/profile'} label="My profile">
                <Stack
                  direction="row"
                  alignItems="center"
                  justifyContent="space-between"
                  flexWrap="wrap"
                >
                  <Typography>{formatLabel(profile.availability)}</Typography>
                  <Button
                    variant="outlined"
                    onClick={() => availability.mutate()}
                    disabled={availability.isPending}
                  >
                    {profile.availability === 'AVAILABLE' ? 'Set limited' : 'Set available'}
                  </Button>
                </Stack>
                {availability.isError && (
                  <Alert severity="warning">Could not update availability.</Alert>
                )}
              </Section>
            )}
          </>
        }
      >
        <State query={flags} label="request settings">
          {enabled && (
            <State query={inbox} label="consultation requests">
              {first && (
                <Focus
                  kicker={
                    <>
                      <IconClock size={18} />
                      {requestTitle(first)}
                    </>
                  }
                  title={first.brief.question}
                  tone="warning"
                >
                  <Typography lineHeight={1.6}>{first.brief.output}</Typography>
                  <Typography fontWeight={500}>
                    {first.brief.offer?.role && (
                      <Box component="span" display={{ xs: 'block', sm: 'inline' }}>
                        {first.brief.offer.role}
                        <Box component="span" display={{ xs: 'none', sm: 'inline' }}>
                          {' '}
                          ·{' '}
                        </Box>
                      </Box>
                    )}
                    {[
                      first.state === 'agreed' && first.quote
                        ? 'Agreed ' + money(first.quote.total, first.quote.currency)
                        : first.brief.offer
                          ? 'Up to ' + money(first.brief.ceiling, first.brief.offer.currency)
                          : 'Colleague',
                      'Due ' +
                        dueDate(first.state === 'agreed' ? first.quote?.due : first.brief.due),
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </Typography>
                  <Next href={requests + '?request=' + first.id}>
                    {first.state === 'agreed'
                      ? 'Review scope'
                      : first.state === 'revision-requested'
                        ? 'Review revision'
                        : 'Review request'}
                  </Next>
                </Focus>
              )}
              {!!more.length && (
                <Section title="Also needs a reply" href={requests}>
                  <RequestRows items={more.slice(0, 2)} base={requests} />
                </Section>
              )}
            </State>
          )}
        </State>
        {!first && setup && (
          <Focus
            kicker={
              <>
                <IconUserCircle />
                Specialist profile
              </>
            }
            title="What can founders ask you for?"
          >
            <Typography>Share your skills and availability with founders and teams.</Typography>
            <Next href={root + '/profile?edit=yes'}>Set up my profile</Next>
          </Focus>
        )}
        <Assignments preview />
        {!!waiting.length && (
          <Section title="With the founder" href={requests}>
            <RequestRows items={waiting.slice(0, 2)} base={requests} />
          </Section>
        )}
        {!first && !waiting.length && enabled && inbox.isSuccess && (
          <Row title="Requests" hint="No open requests" href={requests} icon={<IconMail />} />
        )}
        {!first && (
          <Row title="Find collaborators" icon={<IconCompass />} href={root + '/directory'} />
        )}
      </Split>
    </Screen>
  );
}
