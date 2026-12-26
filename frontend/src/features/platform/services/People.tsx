import {
  Alert,
  Avatar,
  Box,
  Button,
  LinearProgress,
  MenuItem,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import { IconArrowRight, IconMessage, IconUsers, IconHeart } from '@tabler/icons-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';

import { roles, estimate, pathFor, type Offer } from '../journey/journey';
import { matching, OfferSummary } from '../journey/Support';
import { findPath } from '../talent/model';
import { formatLabel } from '../platformTheme';
import { ReviewPage, Split, Row, Next } from '../technical/ReviewLayout';
import type { Team, ExpertProfile } from '../types';

import { fromDetail } from './Detail';
import { matches, pages, terms } from './model';
import { DraftWarning, Pager } from './ServiceList';
import type { Flow } from './useServices';

type Person = {
  key: string;
  name: string;
  description: string;
  terms: string;
  kind: string;
  offer?: Offer;
  team?: Team;
  expert?: ExpertProfile;
};
export function contact(f: Flow, offer?: Offer, step = 'help') {
  return (
    pathFor(f.id) +
    '?' +
    new URLSearchParams({
      step,
      from: 'services',
      ...f.origin,
      ...(f.get('directory') ? { directory: f.get('directory') } : {}),
      ...(f.get('family') ? { family: f.get('family') } : {}),
      ...(f.get('page') ? { page: f.get('page') } : {}),
      ...(offer ? { recipient: offer.recipient, revision: String(offer.revision) } : {}),
    })
  );
}
function directory(f: Flow): Person[] {
  const people: Person[] = [];
  const active = f.help ? roles.flatMap(r => matching(f.offers, r)) : [];
  for (const offer of active)
    people.push({
      key: 'o:' + offer.recipient,
      kind: 'Advice',
      name: offer.name,
      description: offer.role + ' · ' + offer.deliverable,
      terms: estimate(offer) + ' · ' + offer.window,
      offer,
    });
  const ranked = f.team.recommendations.map(r => r.team);
  const teams = new Map([...ranked, ...f.context.teams].map(t => [t.id, t]));
  for (const team of teams.values())
    if (team.active && team.verificationStatus !== 'SUSPENDED')
      people.push({
        key: 't:' + team.id,
        name: team.name,
        kind: 'Teams',
        description:
          team.headline || team.capabilitiesSummary || team.description || 'Delivery team',
        terms: [team.timezone, team.typicalProjectSize, 'Quote needed'].filter(Boolean).join(' · '),
        team,
      });
  for (const expert of f.context.experts.filter(e => e.active))
    people.push({
      key: 'e:' + expert.id,
      name: expert.displayName,
      kind: 'Specialists',
      description: expert.headline || expert.skills || 'Specialist',
      terms: formatLabel(expert.availability) + ' · Quote needed',
      expert,
    });
  const need = f.item?.suggestedTeamRoles
    ?.toLowerCase()
    .split(/[,;]+/)
    .map(r => r.trim())
    .filter(Boolean);
  const relevance = (p: Person) => {
    const rolesForPerson = [
      p.offer?.role,
      p.expert?.headline,
      p.expert?.skills,
      p.team?.capabilitiesSummary,
    ];
    if (
      need?.some(role =>
        rolesForPerson.some(
          v => v && (role.includes(v.toLowerCase()) || v.toLowerCase().includes(role))
        )
      )
    )
      return 3;
    if (p.team && ranked.some(t => t.id === p.team?.id)) return 2;
    return p.offer?.availability === 'AVAILABLE' ? 1 : 0;
  };
  return people.sort((a, b) => relevance(b) - relevance(a));
}
export default function People({ f }: { f: Flow }) {
  const router = useRouter();
  const { url, get, origin, team } = f;
  const query = get('directory'),
    filter = get('family'),
    list = get('page');
  const data = directory(f);
  const search = { ...origin, directory: query, family: filter, page: list };
  const people = data.filter(
    p =>
      (!filter || filter === p.kind) &&
      matches(query, [
        p.description,
        p.name,
        p.terms,
        p.expert?.skills,
        p.team?.capabilitiesSummary,
        p.offer?.language,
      ])
  );
  const page = pages(people, list, 4);
  if (f.view === 'profile') {
    const p = data.find(p => p.key === get('member'));
    return (
      <ReviewPage
        parent={url('team', search)}
        back="Specialists and teams"
        title={p?.name || 'Profile unavailable'}
        sub={f.item?.name || f.product.name}
      >
        {p ? (
          <PersonProfile f={f} p={p} />
        ) : f.loading || f.context.loadingPeople ? (
          <LinearProgress />
        ) : (
          <Typography>
            This profile is no longer available. Choose another person or team.
          </Typography>
        )}
      </ReviewPage>
    );
  }
  return (
    <ReviewPage
      {...fromDetail(f)}
      title="Specialists and teams"
      action={<Button component={Link} href={findPath(f.id,f.item?.id)} variant="contained">Match a service brief</Button>}
      sub={
        f.item
          ? [f.item.name, f.item.suggestedTeamRoles].filter(Boolean).join(' · ')
          : f.product.name
      }
    >
      <Split
        aside={
          <>
            {f.help && (
              <>
                <Typography variant="h4">Ask for advice</Typography>
                <Typography color="text.secondary">
                  Compare estimates or invite a colleague. You’ll see the brief before sending it.
                </Typography>
                <Next href={contact(f)}>Prepare a request</Next>
              </>
            )}
            <Row
              href={url('matches')}
              icon={<IconHeart size={18} />}
              title="Team matches"
              hint={team.hasServicePlan ? 'Compare teams for your plan' : 'How to get a match'}
            />
            <Row href={url('quotes')} icon={<IconMessage size={18} />} title="Requests & quotes" />
            <Row
              href={url('draft')}
              icon={<IconUsers size={18} />}
              title="Saved for delivery"
              hint="Review your draft"
            />
          </>
        }
      >
        {f.item && <ScopeComparison item={f.item} />}
        <Stack
          component="form"
          key={query}
          direction="row"
          flexWrap="wrap"
          gap={1}
          onSubmit={e => {
            e.preventDefault();
            router.push(
              url('team', {
                ...origin,
                directory: String(new FormData(e.currentTarget).get('directory') || ''),
                family: filter,
              })
            );
          }}
        >
          <TextField
            name="directory"
            defaultValue={query}
            size="small"
            label="Name, role or skill"
            sx={{ flex: { xs: '1 1 100%', sm: '1 1 165px' }, minWidth: 0 }}
          />
          <TextField
            select
            label="Show"
            value={filter}
            size="small"
            sx={{ minWidth: 125, flexGrow: { xs: 1, sm: 0 } }}
            onChange={e =>
              router.push(url('team', { ...origin, directory: query, family: e.target.value }))
            }
          >
            <MenuItem value="">Everyone</MenuItem>
            {['Advice', 'Specialists', 'Teams'].map(v => (
              <MenuItem key={v} value={v}>
                {v}
              </MenuItem>
            ))}
          </TextField>
          <Button type="submit" variant="outlined">
            Search
          </Button>
        </Stack>
        {(f.context.peopleError || f.helpError) && (
          <Alert severity="warning">Some profiles could not be loaded.</Alert>
        )}
        {f.context.loadingPeople ? (
          <LinearProgress />
        ) : !people.length ? (
          <>
            <Typography variant="h4">No matching people</Typography>
            {filter || query ? (
              <Button component={Link} href={url('team', origin)}>
                Clear filters
              </Button>
            ) : (
              <Typography>Try another service or save the next step for yourself.</Typography>
            )}
          </>
        ) : (
          <>
            <Box>
              {page.items.map(p => (
                <Row
                  key={p.key}
                  title={p.name}
                  href={url('profile', { ...search, member: p.key })}
                  icon={
                    <Avatar
                      sx={{
                        display: { xs: 'none', sm: 'flex' },
                        width: 38,
                        height: 38,
                        fontSize: 14,
                        bgcolor: 'action.hover',
                        color: 'text.primary',
                      }}
                    >
                      {p.name
                        .trim()
                        .split(/\s+/)
                        .slice(0, 2)
                        .map(n => n[0])
                        .join('')}
                    </Avatar>
                  }
                  hint={
                    <>
                      {p.description}
                      <Box component="span" display="block" color="text.primary" mt={0.5}>
                        {p.terms}
                      </Box>
                    </>
                  }
                  before={
                    <Typography component="span" variant="caption">
                      {p.offer
                        ? 'Consultation · ' + formatLabel(p.offer.availability)
                        : p.team
                          ? 'Delivery team'
                          : 'Specialist'}
                    </Typography>
                  }
                />
              ))}
            </Box>
            <Pager {...page} href={n => url('team', { ...search, page: n })} />
          </>
        )}
        {f.item && (
          <Button component={Link} href={url('solo', origin)}>
            Work on this myself
          </Button>
        )}
      </Split>
    </ReviewPage>
  );
}
function ScopeComparison({ item }: { item: NonNullable<Flow['item']> }) {
  return (
    <Stack gap={0.5} sx={{ borderLeft: 3, borderColor: 'primary.main', pl: 1.75 }}>
      <Typography fontWeight={650}>Full service · {terms(item)}</Typography>
      <Typography color="text.secondary" variant="body2">
        Consultation prices cover the listed advice only. Implementation needs its own scope.
      </Typography>
    </Stack>
  );
}
function PersonProfile({ p, f }: { p: Person; f: Flow }) {
  const { team: t, expert: e, offer } = p;
  const { team, url } = f;
  const row = f.cart?.talentItems.find(x =>
    t ? x.team?.id === t.id : x.expertProfile?.id === e?.id
  );
  const match = t && team.recommendations.find(m => m.team.id === t.id);
  const saved = t && team.activeShortlists.find(a => a.team.id === t.id);
  return (
    <Split
      aside={
        <>
          {offer ? (
            <>
              <Next href={contact(f, offer)}>Prepare request</Next>
              <Typography>No payment or booking. You choose what to send.</Typography>
            </>
          ) : (
            <>
              <Typography variant="h4">Delivery</Typography>
              <Typography>{p.terms}</Typography>
              <DraftWarning f={f} />
              {row ? (
                <>
                  <Next href={url('draft')}>View draft work</Next>
                  <Button
                    disabled={team.isRemovingTalent}
                    onClick={() => team.onRemoveTalent(row.id)}
                  >
                    Remove from draft
                  </Button>
                </>
              ) : (
                <Button
                  variant="contained"
                  disabled={!f.cart || team.isAddingTalent}
                  onClick={() =>
                    match
                      ? team.onAddRecommendationTeam(match)
                      : t
                        ? team.onAddTeam(t)
                        : e && team.onAddExpert(e)
                  }
                >
                  Save to draft
                </Button>
              )}
              <Typography color="text.secondary">
                Saving a profile doesn’t send a request.
              </Typography>
              {t && team.hasServicePlan && (
                <Button
                  variant="outlined"
                  disabled={team.isShortlisting || !!saved}
                  onClick={() => team.onRecordShortlist(t.id, 'ACTIVE')}
                >
                  {saved ? 'Shortlisted' : 'Shortlist team'}
                </Button>
              )}
              <Button component={Link} href={url('quotes')}>
                Requests & quotes
              </Button>
            </>
          )}
        </>
      }
    >
      {offer ? (
        <>
          {f.item && <ScopeComparison item={f.item} />}
          <OfferSummary offer={offer} showName={false} />
        </>
      ) : (
        <>
          <Typography variant="h3">{p.description}</Typography>
          {[
            t?.bio || e?.bio,
            t?.description,
            t?.capabilitiesSummary,
            e?.skills,
            e?.location,
            t?.verificationStatus && formatLabel(t.verificationStatus),
            ...(match?.reasons || []),
          ]
            .filter((v, i, a) => v && v !== p.description && a.indexOf(v) === i)
            .map(v => (
              <Typography key={v}>{v}</Typography>
            ))}
          <Button
            component={Link}
            href={t ? '/teams/' + t.id : '/solo-experts/' + e?.id}
            sx={{ alignSelf: 'flex-start' }}
            endIcon={<IconArrowRight size={18} />}
          >
            Full profile
          </Button>
        </>
      )}
    </Split>
  );
}
