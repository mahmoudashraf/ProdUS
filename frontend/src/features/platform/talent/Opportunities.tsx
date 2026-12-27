import {
  Box,
  Button,
  Chip,
  IconButton,
  LinearProgress,
  MenuItem,
  Stack,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import {
  IconArrowRight,
  IconCalendar,
  IconRefresh,
  IconLock,
  IconChecks,
} from '@tabler/icons-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';

import { CoverageMap } from './Coverage';
import { Caption, Trouble } from './Fields';
import {
  type Need,
  type Match,
  type Me,
  displayDate,
  price,
  date,
  useSave,
  useTalent,
} from './model';
import { Heading, Identity, Sheet, Availability, Tick } from './Network';
import { releaseCheck, releaseChecks } from './releaseChecks';

const route = 'opportunities';
const audiences = { EITHER: 'Experts and teams', EXPERT: 'Experts only', TEAM: 'Teams only' };
type Audience = keyof typeof audiences;
type Card = Pick<Need, 'services' | 'budget' | 'currency' | 'due'> & {
  template: string;
  audience: Audience;
};
type Opening = {
  card: Card & { id: string };
  listings: { provider: string; name: string; revision: number; team: boolean }[];
  interest: string | null;
};
type Mine = {
  card: Opening['card'];
  brief: Need;
  fixService: string | null;
  replies: { id: string; profile: Match }[];
  open: boolean;
};

function Release({ card, me }: { card: Card; me: Me }) {
  const check = releaseCheck(card.template);
  return (
    <Stack gap={1.5}>
      <Box
        component="img"
        alt=""
        src={'/assets/images/profile/' + check?.image}
        sx={{
          height: 105,
          width: '100%',
          objectFit: 'cover',
          objectPosition: '72% 48%',
          borderRadius: 1,
        }}
      />
      <Stack direction="row" flexWrap="wrap" alignItems="center" gap={1}>
        <Chip label={audiences[card.audience]} size="small" color="success" variant="outlined" />
        <Caption>
          {card.budget ? 'Up to ' + price(card.budget, card.currency) : 'Quote in ' + card.currency}
        </Caption>
      </Stack>
      <Typography variant="h3">{check?.title}</Typography>
      <Typography>{check?.outcome}</Typography>
      <Box sx={{ borderLeft: 3, borderColor: 'success.main', pl: 1.5 }}>
        <Typography fontWeight={650} mb={0.5}>
          Expected proof
        </Typography>
        <Typography>{check?.proof}</Typography>
      </Box>
      <Typography fontWeight={600}>
        {me.services
          .filter(s => card.services.includes(s.id))
          .map(s => s.name)
          .join(' · ')}
      </Typography>
      <Stack direction="row" gap={1} alignItems="center">
        <IconCalendar size={18} />
        <Caption>Delivery by {displayDate(card.due)}</Caption>
      </Stack>
    </Stack>
  );
}

export function ShareCheck({
  me,
  need,
  fixService,
  preset,
}: {
  me: Me;
  need: Need;
  fixService: string | undefined;
  preset: string | undefined;
}) {
  const [template, set] = useState(preset ?? '');
  const [audience, pick] = useState<Audience>('EITHER');
  const [id] = useState(() => crypto.randomUUID());
  const save = useSave();
  const router = useRouter();
  return (
    <Box component="details" sx={{ borderTop: 1, borderColor: 'divider', pt: 2 }}>
      <summary>Invite interest instead</summary>
      <Stack gap={2} mt={2}>
        <Caption>
          Only eligible providers can see this release check. You choose who receives your private
          brief.
        </Caption>
        <TextField
          select
          label="Release check"
          value={template}
          onChange={e => set(e.target.value)}
        >
          {releaseChecks.map(c => (
            <MenuItem key={c.id} value={c.id}>
              {c.title}
            </MenuItem>
          ))}
        </TextField>
        <TextField
          select
          label="Open to"
          value={audience}
          onChange={e => pick(e.target.value as Audience)}
        >
          {Object.entries(audiences).map(([id, label]) => (
            <MenuItem key={id} value={id}>
              {label}
            </MenuItem>
          ))}
        </TextField>
        {template && (
          <>
            <Typography variant="h4">What providers will see</Typography>
            <Release card={{ ...need, template, audience }} me={me} />
            <Stack direction="row" gap={1}>
              <IconLock size={18} style={{ flexShrink: 0 }} />
              <Caption>
                Your identity, product, finding and custom text stay private. Close the check at any
                time.
              </Caption>
            </Stack>
            <Trouble error={save.error} />
            {need.due > date(90) ? (
              <Caption>Open checks need a delivery date within 90 days.</Caption>
            ) : (
              <Button
                disabled={save.isPending || save.isSuccess}
                variant="outlined"
                onClick={() => {
                  // Refetching matches can unmount this preview before a per-component callback runs.
                  void save
                    .mutateAsync({
                      path: route,
                      data: { id, need, fixService, template, audience },
                    })
                    .then(
                      () => router.push('/experts?view=notices'),
                      () => undefined
                    );
                }}
              >
                Publish release check
              </Button>
            )}
          </>
        )}
      </Stack>
    </Box>
  );
}

function Respond({ item, me }: { item: Opening; me: Me }) {
  const [selected, choose] = useState('');
  const save = useSave();
  const offer = item.listings.find(p => p.provider === selected) ?? item.listings[0]!;
  const path = route + '/' + item.card.id;
  return (
    <Sheet
      aside={
        <>
          <Typography variant="h4">{item.interest ? 'Interest sent' : 'Respond as'}</Typography>
          {item.interest ? (
            <>
              <Caption>
                You have not agreed to any work. The owner may send a private request.
              </Caption>
              <Button
                disabled={save.isPending}
                onClick={() => save.mutate({ path: path + '/withdraw/' + item.interest, data: {} })}
              >
                Withdraw interest
              </Button>
            </>
          ) : (
            <>
              {item.listings.length === 1 ? (
                <Typography>{offer.name}</Typography>
              ) : (
                <TextField
                  select
                  label="Your listing"
                  value={offer.provider}
                  onChange={e => choose(e.target.value)}
                >
                  {item.listings.map(p => (
                    <MenuItem key={p.provider} value={p.provider}>
                      {p.name}
                    </MenuItem>
                  ))}
                </TextField>
              )}
              <Tick>All requested services offered</Tick>
              <Caption>
                The owner sees this listing, its rates and availability. You can withdraw before
                they request a quote.
              </Caption>
              <Button
                variant="contained"
                disabled={save.isPending}
                onClick={() =>
                  save.mutate({
                    path: path + '/interest',
                    data: { provider: offer.provider, revision: offer.revision },
                  })
                }
              >
                I&apos;m interested
              </Button>
            </>
          )}
          <Trouble error={save.error} />
        </>
      }
    >
      <Release me={me} card={item.card} />
    </Sheet>
  );
}

function Inbox({ item, me }: { item: Mine; me: Me }) {
  const save = useSave();
  const [choice, select] = useState('');
  const [request] = useState(() => crypto.randomUUID());
  const path = route + '/' + item.card.id;
  const current = item.replies.find(r => r.id === choice) ?? item.replies[0];
  const p = current?.profile;
  const router = useRouter();
  return (
    <Sheet
      first
      aside={
        <>
          <Stack direction="row" alignItems="center" gap={1}>
            <IconLock size={18} />
            <Typography variant="h4">Your private brief</Typography>
          </Stack>
          <Typography>{item.brief.outcome}</Typography>
          <Caption>How to verify</Caption>
          <Typography>{item.brief.proof}</Typography>
          {item.brief.stack && <Caption>{item.brief.stack}</Caption>}
          {item.fixService && <Tick>Assignment includes a verification task.</Tick>}
          <Button
            disabled={save.isPending}
            onClick={() => save.mutate({ path: path + '/close', data: {} })}
          >
            Close release check
          </Button>
          <Trouble error={save.error} />
        </>
      }
    >
      <Release me={me} card={item.card} />
      <Stack sx={{ borderTop: 1, borderColor: 'divider', pt: 2 }} gap={1.5}>
        <Typography variant="h4">
          {item.open
            ? 'Interested providers (' + item.replies.length + ')'
            : 'Unavailable or expired'}
        </Typography>
        {current && p ? (
          <>
            {item.replies.length > 1 && (
              <TextField
                select
                label="Compare replies"
                value={current.id}
                onChange={e => select(e.target.value)}
              >
                {item.replies.map(r => (
                  <MenuItem key={r.id} value={r.id}>
                    {r.profile.name}
                  </MenuItem>
                ))}
              </TextField>
            )}
            <Identity person={p} />
            <Availability person={p} />
            <CoverageMap match={p} />
            {p.reasons.map(r => (
              <Tick key={r}>{r}</Tick>
            ))}
            {p.gaps.map(g => (
              <Caption key={g}>{g}</Caption>
            ))}
            <Typography>{p.experience}</Typography>
            <Caption>
              Only {p.lead} receives your private brief. Sending closes the check and requests a
              quote. No product access is granted.
            </Caption>
            <Button
              variant="contained"
              disabled={save.isPending}
              endIcon={<IconArrowRight size={18} />}
              onClick={() => {
                void save
                  .mutateAsync({ path: path + '/choose', data: { interest: current.id, request } })
                  .then(
                    () => router.push('/experts?view=requests&request=' + request),
                    () => undefined
                  );
              }}
            >
              Send brief to {p.name}
            </Button>
          </>
        ) : item.open ? (
          <Caption>No current replies. You can still contact a match directly.</Caption>
        ) : null}
      </Stack>
    </Sheet>
  );
}

export function Opportunities({ me, mine = false }: { me: Me; mine?: boolean }) {
  const inbox = useTalent<Mine[]>(route + '/mine', mine);
  const board = useTalent<Opening[]>(route, !mine);
  const query = mine ? inbox : board;
  return (
    <>
      {!mine && (
        <Button component={Link} href="/experts?view=workspace" sx={{ alignSelf: 'start' }}>
          Back to my work
        </Button>
      )}
      <Heading
        title={mine ? 'My release checks' : 'Open release checks'}
        action={
          <Tooltip title="Refresh checks">
            <IconButton aria-label="Refresh checks" onClick={() => query.refetch()}>
              <IconRefresh size={18} />
            </IconButton>
          </Tooltip>
        }
        sub={
          mine
            ? 'Choose one reply to request a private quote.'
            : 'For your current offers, service coverage and availability.'
        }
      />
      {query.error ? (
        <Trouble error={query.error} />
      ) : !query.data ? (
        <LinearProgress />
      ) : query.data.length === 0 ? (
        <Stack alignItems="center" gap={1.5} py={3}>
          <IconChecks size={26} />
          <Typography>{mine ? 'No published checks' : 'No matching checks right now'}</Typography>
          <Button component={Link} href={mine ? '/experts?view=find' : '/experts?view=rates'}>
            {mine ? 'Find expert help' : 'Review availability'}
          </Button>
        </Stack>
      ) : mine ? (
        inbox.data?.map(item => <Inbox key={item.card.id} item={item} me={me} />)
      ) : (
        board.data?.map(item => <Respond key={item.card.id} item={item} me={me} />)
      )}
    </>
  );
}
