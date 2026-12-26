import { Box, Button, Chip, Stack, Typography } from '@mui/material';
import {
  IconArrowRight,
  IconBriefcase,
  IconCalendar,
  IconCircleCheck,
  IconInbox,
  IconSettings,
  IconUsers,
} from '@tabler/icons-react';
import Link from 'next/link';
import {
  type Candidate,
  type Me,
  type Work,
  date,
  displayDate,
  openOffer,
  price,
  requestPath,
  status,
  useTalent,
  useSave,
} from './model';
import { Caption, Trouble } from './Fields';
import { Availability, Heading, Identity, Jump, Sheet, Tags, Tick } from './Network';

export function WorkRows({ items }: { items: Work[] }) {
  return (
    <Stack>
      {items.map(w => (
        <Jump
          key={w.id}
          href={requestPath(w)}
          label={w.services.join(', ')}
          detail={
            <Stack gap={0.45}>
              <span>
                {w.team ? 'Team' : 'Expert'} · {w.name} · Due {displayDate(w.due)}
              </span>
              <span>{w.outcome}</span>
              {w.state === 'ACCEPTED' && w.response && <span>Owner feedback: {w.response}</span>}
              <Stack direction="row" gap={1} alignItems="center" flexWrap="wrap">
                <Chip
                  size="small"
                  label={
                    !w.mine && w.state === 'SENT'
                      ? 'Send a quote'
                      : !w.mine && w.state === 'ASSIGNED'
                        ? w.response
                          ? 'Revise delivery'
                          : 'Submit evidence'
                        : status(w.state)
                  }
                  color={w.state === 'ACCEPTED' ? 'success' : 'default'}
                />
                <Typography variant="body2" color="text.primary" fontWeight={600}>
                  {w.total
                    ? price(w.total, w.currency)
                    : w.budget
                      ? 'Up to ' + price(w.budget, w.currency)
                      : 'Quote in ' + w.currency}
                </Typography>
              </Stack>
            </Stack>
          }
        />
      ))}
    </Stack>
  );
}

function Rates({ item, me }: { item: Candidate; me: Me }) {
  const save = useSave();
  return (
    <Stack gap={1.5}>
      <Identity person={item} verified={item.state === 'VERIFIED'} />
      <Availability person={item} />
      <Caption>
        Capacity: {item.capacity} · Offer ends {displayDate(item.until)}
      </Caption>
      <Tick>
        {openOffer(item, me)
          ? 'Visible for matching'
          : item.state !== 'VERIFIED'
            ? status(item.state)
            : !item.optedIn
              ? 'Not taking requests'
              : item.until < date()
                ? 'Offer expired'
                : item.remaining < 1
                  ? 'No free slots'
                  : !item.ready
                    ? 'Profile or team lead unavailable'
                    : 'Awaiting pool selection'}
      </Tick>
      <Trouble error={save.error} />
      <Stack direction="row" flexWrap="wrap" gap={1}>
        {!['PAUSED', 'REVOKED'].includes(item.state) && (
          <Button
            component={Link}
            href={'/experts?view=apply&edit=' + item.id + '&rates=1'}
            variant="outlined"
          >
            Edit rates and dates
          </Button>
        )}
        {item.state === 'VERIFIED' && (
          <Button
            disabled={save.isPending}
            onClick={() =>
              save.mutate({
                path: 'applications/' + item.id + '/visibility',
                data: { enabled: !item.optedIn, revision: item.revision },
              })
            }
          >
            {item.optedIn ? 'Stop new requests' : 'Start taking requests'}
          </Button>
        )}
      </Stack>
    </Stack>
  );
}

export function Workspace({ me, view }: { me: Me; view: string }) {
  const work = useTalent<Work[]>('requests');
  const solo = me.applications.find(c => !c.team);
  const rows = (work.data ?? []).filter(w => !w.mine);
  const incoming = rows.filter(w => w.state === 'SENT');
  const active = rows.filter(w => ['QUOTED', 'ASSIGNED', 'DELIVERED'].includes(w.state));
  const completed = rows.filter(w => w.state === 'ACCEPTED');
  const personal = me.applications.filter(c => openOffer(c, me));
  const rep = view === 'reputation';
  const rates = view === 'rates';
  const offers = view === 'opportunities';
  const focus = offers ? incoming : rep ? completed : [...incoming, ...active];
  const title = rates
    ? 'Availability & rates'
    : rep
      ? 'Delivery history'
      : offers
        ? 'Opportunities'
        : 'Expert workspace';
  const history = rows.filter(w => w.state === 'CANCELLED' || w.state === 'DECLINED');
  return (
    <>
      <Heading
        title={title}
        sub={
          rep
            ? 'Engagements accepted by product owners'
            : rates
              ? 'Offers for new requests'
              : offers
                ? 'Private requests sent directly to you'
                : solo?.headline
        }
        action={
          <Button
            component={Link}
            href="/experts?view=apply"
            variant="outlined"
            startIcon={<IconSettings size={17} />}
          >
            {solo ? 'Manage profile' : 'Set up profile'}
          </Button>
        }
      />
      <Trouble error={work.error} />
      {work.data && !offers && !rates && !rep && (
        <Stack
          direction="row"
          sx={{ borderBlock: 1, borderColor: 'divider', py: 2 }}
          divider={<Box sx={{ borderLeft: 1, borderColor: 'divider' }} />}
        >
          {[
            { label: 'New requests', n: incoming.length, view: 'opportunities', Icon: IconInbox },
            { label: 'In progress', n: active.length, view: 'engagements', Icon: IconBriefcase },
            { label: 'Accepted', n: completed.length, view: 'reputation', Icon: IconCircleCheck },
          ].map(({ label, n, view: target, Icon }) => (
            <Button
              component={Link}
              key={label}
              href={'/experts?view=' + target}
              sx={{ flex: 1, gap: 1.5, minWidth: 0, flexDirection: { xs: 'column', sm: 'row' } }}
            >
              <Icon size={21} />
              <Box>
                <Typography fontSize={23} fontWeight={700} color="text.primary">
                  {n}
                </Typography>
                <Caption>{label}</Caption>
              </Box>
            </Button>
          ))}
        </Stack>
      )}
      <Sheet
        aside={
          <>
            {rates ? (
              <>
                <Typography variant="h4">Taking new work</Typography>
                <Caption>
                  Individual and team work share the lead’s capacity. Accepted deliveries free an
                  opening. Pausing requests keeps current agreements in place.
                </Caption>
                <Caption>Changes to rates and dates require another review.</Caption>
              </>
            ) : solo ? (
              <>
                <Identity person={solo} verified={solo.state === 'VERIFIED'} />
                <Tags skills={solo.skills} />
                <Tick>LinkedIn connected</Tick>
                <Caption>
                  {status(solo.state)} · {personal.length} active{' '}
                  {personal.length === 1 ? 'listing' : 'listings'}
                </Caption>
                {solo.note && <Typography>{solo.note}</Typography>}
                {rep &&
                  me.applications.map(c => (
                    <Stack key={c.id} direction="row" gap={1} justifyContent="space-between">
                      <Typography>{c.name}</Typography>
                      <Typography fontWeight={600}>{c.completed} accepted</Typography>
                    </Stack>
                  ))}
              </>
            ) : (
              <Caption>Your profile stays private until approval and opt-in.</Caption>
            )}
            <Stack>
              {!rates && (
                <Jump
                  href="/experts?view=rates"
                  label="Availability & rates"
                  leading={<IconCalendar size={20} />}
                />
              )}
              <Jump href="/experts?view=teams" label="My teams" leading={<IconUsers size={20} />} />
              {!rep && (
                <Jump
                  href="/experts?view=reputation"
                  label="Reputation"
                  detail="Owner-accepted deliveries"
                  leading={<IconCircleCheck size={20} />}
                />
              )}
            </Stack>
          </>
        }
      >
        {rates ? (
          me.applications.length ? (
            me.applications.map(c => <Rates key={c.id} item={c} me={me} />)
          ) : (
            <Typography>No offers yet.</Typography>
          )
        ) : (
          <>
            <Typography variant="h3">
              {rep ? 'Accepted deliveries' : offers ? 'Awaiting your quote' : 'Your work'}
            </Typography>
            {work.isLoading && <Caption>Loading requests...</Caption>}
            {work.data &&
              (!focus.length ? (
                <Stack gap={1} sx={{ py: 4, alignItems: 'center' }}>
                  <IconInbox size={32} />
                  <Typography fontWeight={600}>
                    {rep
                      ? 'No accepted deliveries yet'
                      : offers
                        ? 'No new requests'
                        : 'No open engagements'}
                  </Typography>
                  {!rep && (
                    <Button
                      component={Link}
                      href={'/experts?view=' + (personal.length ? 'requests' : 'apply')}
                      endIcon={<IconArrowRight size={16} />}
                    >
                      {personal.length ? 'All requests' : 'Review my profile'}
                    </Button>
                  )}
                </Stack>
              ) : (
                <WorkRows items={focus} />
              ))}
            {offers && !!history.length && (
              <details>
                <summary>Past requests ({history.length})</summary>
                <WorkRows items={history} />
              </details>
            )}
          </>
        )}
      </Sheet>
    </>
  );
}
