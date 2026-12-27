import { Box, Button, Chip, Stack, Typography } from '@mui/material';
import {
  IconArrowRight,
  IconBook2,
  IconBriefcase,
  IconCalendar,
  IconCircleCheck,
  IconInbox,
  IconSettings,
  IconUsers,
  IconReportAnalytics,
} from '@tabler/icons-react';
import Link from 'next/link';

import { MyContributions } from './Contributions';
import { TeamJobs } from './Coverage';
import { Caption, Trouble } from './Fields';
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
import { Availability, Heading, Identity, Jump, Sheet, Tags, Tick } from './Network';
import { releaseChecks } from './releaseChecks';

function NextAction({ work }: { work: Work }) {
  const quote = work.state === 'SENT';
  return (
    <Stack spacing={1.75}>
      <Stack
        direction="row"
        gap={1}
        alignItems="center"
        justifyContent="space-between"
        flexWrap="wrap"
      >
        <Typography fontWeight={600} color="primary.main">
          {work.services.join(', ')}
        </Typography>
        <Caption>Due {displayDate(work.due)}</Caption>
      </Stack>
      <Typography variant="h3">{work.outcome}</Typography>
      <Caption>
        {work.team ? 'Team' : 'Expert'} · {work.name} ·{' '}
        {work.total
          ? price(work.total, work.currency)
          : work.budget
            ? 'Up to ' + price(work.budget, work.currency)
            : 'Quote in ' + work.currency}
      </Caption>
      {work.response && <Typography>Requested changes: {work.response}</Typography>}
      <Box sx={{ borderLeft: 3, borderColor: 'success.main', pl: 2 }}>
        <Stack direction="row" alignItems="center" gap={1} mb={0.75}>
          <IconReportAnalytics size={18} />
          <Typography variant="h4">How to verify</Typography>
        </Stack>
        <Typography>{work.proof}</Typography>
      </Box>
      <Button
        component={Link}
        href={requestPath(work)}
        variant="contained"
        sx={{ alignSelf: 'start' }}
        endIcon={<IconArrowRight size={18} />}
      >
        {quote ? 'Review brief' : work.response ? 'Revise delivery' : 'Submit evidence'}
      </Button>
    </Stack>
  );
}

function Checks() {
  return (
    <Stack gap={1.5}>
      <Stack direction="row" gap={1} alignItems="center">
        <IconBook2 size={20} />
        <Typography variant="h3">Release checks</Typography>
      </Stack>
      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: { xs: '1fr', sm: 'repeat(3,minmax(0,1fr))' },
          gap: 2,
        }}
      >
        {releaseChecks.map(c => (
          <Button
            key={c.id}
            component={Link}
            href={'/experts?view=knowledge&check=' + c.id}
            sx={{
              display: 'flex',
              flexDirection: { xs: 'row', sm: 'column' },
              alignItems: { xs: 'center', sm: 'stretch' },
              textAlign: 'left',
              p: 0,
              gap: 1.5,
              color: 'text.primary',
              whiteSpace: 'normal',
            }}
          >
            <Box
              component="img"
              src={'/assets/images/profile/' + c.image}
              alt=""
              sx={{
                width: { xs: 76, sm: '100%' },
                height: { xs: 68, sm: 104 },
                objectFit: 'cover',
                objectPosition: '70% 62%',
                borderRadius: 1,
              }}
            />
            <Stack
              direction="row"
              gap={1}
              alignItems="center"
              justifyContent="space-between"
              flex={1}
              pb={0.75}
            >
              <Box>
                <Typography fontWeight={650}>{c.title}</Typography>
                <Caption>{c.partner}</Caption>
              </Box>
              <IconArrowRight size={18} style={{ flexShrink: 0 }} />
            </Stack>
          </Button>
        ))}
      </Box>
    </Stack>
  );
}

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
                    !w.mine && w.state === 'SENT' && w.available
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
  const active = rows.filter(w =>
    ['TEAM_REVIEW', 'QUOTED', 'ASSIGNED', 'DELIVERED'].includes(w.state)
  );
  const completed = rows.filter(w => w.state === 'ACCEPTED');
  const personal = me.applications.filter(c => openOffer(c, me));
  const rep = view === 'reputation';
  const rates = view === 'rates';
  const offers = view === 'opportunities';
  const focus = offers ? incoming : rep ? completed : [...incoming, ...active];
  const home = view === 'workspace';
  const next = home
    ? focus
        .filter(w => w.state === 'ASSIGNED' || (w.state === 'SENT' && w.available))
        .sort((a, b) => a.due.localeCompare(b.due))[0]
    : undefined;
  const title = rates
    ? 'Availability & rates'
    : rep
      ? 'Delivery history'
      : offers
        ? 'Incoming requests'
        : 'Your work';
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
            href={home ? '/experts?view=engagements' : '/experts?view=apply'}
            variant="outlined"
            startIcon={home ? <IconBriefcase size={17} /> : <IconSettings size={17} />}
          >
            {home ? 'All engagements' : solo ? 'Manage profile' : 'Set up profile'}
          </Button>
        }
      />
      <Trouble error={work.error} />
      {home && me.enrolled && <TeamJobs />}
      {home && <MyContributions />}
      {home && work.data && <Typography variant="h3">Service engagements</Typography>}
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
              <Box textAlign={{ xs: 'center', sm: 'left' }}>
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
                {me.enrolled && <Tick>LinkedIn connected</Tick>}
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
              {(home || offers) && personal.length > 0 && (
                <Jump
                  href="/experts?view=checks"
                  label="Open release checks"
                  detail="Products looking for help"
                  leading={<IconReportAnalytics size={20} />}
                />
              )}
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
            {next ? (
              <NextAction work={next} />
            ) : (
              <Typography variant="h3">
                {rep
                  ? 'Accepted deliveries'
                  : offers
                    ? 'Awaiting your quote'
                    : focus.length
                      ? 'Open requests'
                      : 'Next up'}
              </Typography>
            )}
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
                        : 'No open service requests'}
                  </Typography>
                  {home && solo?.state === 'SUBMITTED' && (
                    <Caption>Your application is under review.</Caption>
                  )}
                  {!rep && (
                    <Button
                      component={Link}
                      href={
                        '/experts?view=' +
                        (home && solo ? 'teams' : personal.length ? 'engagements' : 'apply')
                      }
                      endIcon={<IconArrowRight size={16} />}
                    >
                      {home && solo
                        ? 'View teams & invitations'
                        : personal.length
                          ? 'All engagements'
                          : 'Review my profile'}
                    </Button>
                  )}
                </Stack>
              ) : (
                <WorkRows items={focus.filter(w => w !== next)} />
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
      {home && <Checks />}
    </>
  );
}
