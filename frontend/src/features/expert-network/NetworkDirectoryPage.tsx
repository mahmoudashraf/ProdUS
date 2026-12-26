'use client';
import { Box, Button, Stack, TextField, MenuItem } from '@mui/material';
import { IconAdjustmentsHorizontal } from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useState } from 'react';

import { formatLabel } from '../platform/PlatformComponents';

import { networkApi } from './api';
import { PersonAvatar } from './NetworkSharedPanels';
import { Screen, Section, Empty, State, Row, root } from './NetworkUI';
export function NetworkDirectoryPage() {
  const params = useSearchParams();
  const [query, setQuery] = useState(params?.get('name') || '');
  const [entityFilter, setEntityFilter] = useState(params?.get('show') || 'ALL');
  const [availabilityFilter, setAvailabilityFilter] = useState(
    params?.get('availability') || 'ALL'
  );
  const [verificationFilter, setVerificationFilter] = useState(params?.get('status') || 'ALL');
  const [filtersOpen, setFiltersOpen] = useState(
    [entityFilter, availabilityFilter, verificationFilter].some(v => v !== 'ALL')
  );
  const [expertLimit, moreExperts] = useState(6);
  const [teamLimit, moreTeams] = useState(6);
  const experts = useQuery({
    queryKey: ['network', 'experts'],
    queryFn: networkApi.experts,
    retry: false,
  });
  const teams = useQuery({
    queryKey: ['network', 'teams'],
    queryFn: networkApi.teams,
    retry: false,
  });
  const back =
    '?returnTo=' +
    encodeURIComponent(
      root +
        '/directory?' +
        new URLSearchParams({
          name: query,
          show: entityFilter,
          availability: availabilityFilter,
          status: verificationFilter,
        })
    );
  const normalizedQuery = query.trim().toLowerCase();
  const visibleExperts = (experts.data || []).filter(
    expert =>
      entityFilter !== 'TEAMS' &&
      (availabilityFilter === 'ALL' || expert.availability === availabilityFilter) &&
      `${expert.displayName} ${expert.headline} ${expert.skills}`
        .toLowerCase()
        .includes(normalizedQuery)
  );
  const visibleTeams = (teams.data || []).filter(
    team =>
      entityFilter !== 'EXPERTS' &&
      (verificationFilter === 'ALL' || team.verificationStatus === verificationFilter) &&
      `${team.name} ${team.headline} ${team.capabilitiesSummary}`
        .toLowerCase()
        .includes(normalizedQuery)
  );

  return (
    <Screen
      title="Find collaborators"
      action={
        <Button component={Link} href={root + '/formation'}>
          Team openings
        </Button>
      }
    >
      <Box>
        <Stack direction="row" gap={1}>
          <TextField
            fullWidth
            label="Name, skill or service"
            value={query}
            onChange={e => setQuery(e.target.value)}
          />
          <Button
            variant="outlined"
            aria-expanded={filtersOpen}
            onClick={() => setFiltersOpen(!filtersOpen)}
            startIcon={<IconAdjustmentsHorizontal size={17} />}
          >
            Filters
          </Button>
        </Stack>
        {filtersOpen && (
          <Box
            sx={{
              display: 'grid',
              gridTemplateColumns: { xs: '1fr', md: 'repeat(3, 1fr)' },
              gap: 1.5,
              mt: 2,
            }}
          >
            <TextField
              select
              label="Show"
              value={entityFilter}
              onChange={event => setEntityFilter(event.target.value as typeof entityFilter)}
            >
              <MenuItem value="ALL">Experts and teams</MenuItem>
              <MenuItem value="EXPERTS">Experts only</MenuItem>
              <MenuItem value="TEAMS">Teams only</MenuItem>
            </TextField>
            <TextField
              select
              label="Expert availability"
              value={availabilityFilter}
              onChange={event =>
                setAvailabilityFilter(event.target.value as typeof availabilityFilter)
              }
              disabled={entityFilter === 'TEAMS'}
            >
              <MenuItem value="ALL">Any availability</MenuItem>
              <MenuItem value="AVAILABLE">Available</MenuItem>
              <MenuItem value="LIMITED">Limited</MenuItem>
              <MenuItem value="BUSY">Busy</MenuItem>
              <MenuItem value="OFFLINE">Offline</MenuItem>
            </TextField>
            <TextField
              select
              label="Team status"
              value={verificationFilter}
              onChange={event =>
                setVerificationFilter(event.target.value as typeof verificationFilter)
              }
              disabled={entityFilter === 'EXPERTS'}
            >
              <MenuItem value="ALL">Any team status</MenuItem>
              <MenuItem value="SUSPENDED">Suspended</MenuItem>
              <MenuItem value="APPLIED">Applied</MenuItem>
              <MenuItem value="VERIFIED">Verified</MenuItem>
              <MenuItem value="CERTIFIED">Certified</MenuItem>
              <MenuItem value="SPECIALIST">Specialist</MenuItem>
              <MenuItem value="OPERATIONS_READY">Operations ready</MenuItem>
            </TextField>
          </Box>
        )}
      </Box>
      {entityFilter !== 'TEAMS' && (
        <Section title="Specialists">
          <State query={experts} label="specialists">
            {visibleExperts.slice(0, expertLimit).map(p => (
              <Row
                key={p.id}
                title={p.displayName}
                icon={<PersonAvatar name={p.displayName} src={p.profilePhotoUrl} />}
                hint={[p.headline, formatLabel(p.availability), p.skills]
                  .filter(Boolean)
                  .join(' · ')}
                href={root + '/experts/' + p.id + back}
              />
            ))}
            {visibleExperts.length > expertLimit && (
              <Button onClick={() => moreExperts(expertLimit + 12)}>More specialists</Button>
            )}
            {!visibleExperts.length && <Empty>No matching specialists.</Empty>}
          </State>
        </Section>
      )}
      {entityFilter !== 'EXPERTS' && (
        <Section title="Teams">
          <State query={teams} label="teams">
            {visibleTeams.slice(0, teamLimit).map(t => (
              <Row
                key={t.id}
                title={t.name}
                icon={<PersonAvatar name={t.name} src={t.profilePhotoUrl} square />}
                hint={[
                  t.headline || t.description,
                  formatLabel(t.verificationStatus),
                  t.capabilitiesSummary,
                ]
                  .filter(Boolean)
                  .join(' · ')}
                href={root + '/teams/' + t.id + back}
              />
            ))}
            {visibleTeams.length > teamLimit && (
              <Button onClick={() => moreTeams(teamLimit + 12)}>More teams</Button>
            )}
            {!visibleTeams.length && <Empty>No matching teams.</Empty>}
          </State>
        </Section>
      )}
    </Screen>
  );
}
