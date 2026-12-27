import {
  Alert,
  Box,
  Button,
  Chip,
  LinearProgress,
  MenuItem,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import { IconArrowRight, IconBriefcase, IconEdit, IconListCheck } from '@tabler/icons-react';
import { useMutation, useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useState } from 'react';

import useAuth from '@/hooks/useAuth';

import { postJson } from '../api';
import { type Note, linked } from '../technical/reviewNotes';
import { useReviewNotes } from '../technical/useReviewNotes';

import { CoverageMap } from './Coverage';
import { Caption, Money, Pair, Services, Trouble } from './Fields';
import {
  type Match,
  type Me,
  type Need,
  type Product,
  initialBrief,
  date,
  displayDate,
  price,
  useSave,
  useTalent,
  notePath,
} from './model';
import { Availability, Heading, Identity, Sheet, Tags, Tick } from './Network';
import { ShareCheck } from './Opportunities';
import { releaseCheck } from './releaseChecks';

function Profile({ match: m }: { match: Match }) {
  return (
    <Stack spacing={2}>
      <Identity person={m} />
      <Tags skills={m.skills} />
      <Availability person={m} />
      <CoverageMap match={m} />
      <Box>
        <Typography variant="h4" mb={0.75}>
          Why this match
        </Typography>
        <Stack gap={0.65}>
          {m.reasons
            .filter(r => !r.startsWith('Related experience:') && r !== 'Available now')
            .map(r => (
              <Tick key={r}>{r}</Tick>
            ))}
        </Stack>
      </Box>
      <Box>
        <Typography variant="h4" mb={0.5}>
          Relevant work
        </Typography>
        <Typography>{m.experience}</Typography>
        <Stack direction="row" gap={1} alignItems="center" flexWrap="wrap" mt={0.5}>
          <Button href={m.portfolio} rel="noopener noreferrer" target="_blank">
            View portfolio
          </Button>
          <Caption>
            {m.completed
              ? m.completed +
                ' accepted ' +
                (m.completed === 1 ? 'delivery' : 'deliveries') +
                ' on ProdUS'
              : 'No accepted deliveries yet'}
          </Caption>
        </Stack>
      </Box>
      {m.gaps.map(g => (
        <Typography key={g} color="warning.dark">
          {g}
        </Typography>
      ))}
      <Caption>Offer valid through {displayDate(m.until)}</Caption>
    </Stack>
  );
}

function Brief({
  product,
  me,
  note,
  service,
  assist,
}: {
  product: Product;
  me: Me;
  note: Note | undefined;
  service: string | undefined;
  assist: boolean;
}) {
  const params = useSearchParams();
  const preset = !note && !service ? releaseCheck(params?.get('check')) : undefined;
  const [need, set] = useState<Need>(() => ({
    ...initialBrief(product.id, product.stack, service, note),
    ...(preset && { outcome: preset.outcome, proof: preset.proof }),
  }));
  const track =
    note?.saved?.result === 'complete' &&
    !note.tasks.length &&
    note.source &&
    (!note.note || note.note.data.planningEligible === true) &&
    !['later', 'dismissed'].includes(note.disposition ?? '');
  const fixService = track ? need.services[0] : undefined;
  const [selected, choose] = useState<Match>();
  const [viewed, show] = useState<string>();
  const [command, rekey] = useState(() => crypto.randomUUID());
  const [requested, setRequested] = useState(false);
  const { user } = useAuth();
  const match = useQuery({
    queryKey: ['talent', user?.id, 'shortlist', need],
    enabled: requested,
    queryFn: () => postJson<Match[], Need>('/talent/match', need),
    retry: false,
    gcTime: 0,
    refetchOnWindowFocus: 'always',
  });
  const advice = useMutation({
    mutationFn: () =>
      postJson<{ assisted: boolean; questions: { question: string }[] }, Need>(
        '/talent/brief-check',
        need
      ),
    retry: false,
  });
  const save = useSave();
  const change = (patch: Partial<Need>) => {
    set({ ...need, ...patch });
    choose(undefined);
    show(undefined);
    copy(false);
    setRequested(false);
    advice.reset();
    save.reset();
    rekey(crypto.randomUUID());
  };
  const ready =
    need.outcome.trim() && need.proof.trim() && need.services.length && need.due >= date();
  const sending = save.isPending || save.isSuccess;
  const [copied, copy] = useState(false);
  const serviceNames = me.services
    .filter(s => need.services.includes(s.id))
    .map(s => s.name)
    .join(', ');
  if (save.isSuccess)
    return (
      <Stack spacing={2}>
        <Alert severity="success">Brief sent to {selected?.name}. No access granted.</Alert>
        <Button
          variant="contained"
          component={Link}
          href={'/experts?view=requests&request=' + command}
        >
          Track request
        </Button>
      </Stack>
    );
  const index = Math.max(0, match.data?.findIndex(m => m.id === viewed) ?? 0);
  const best = match.data?.[index];
  const selectedIsCurrent =
    selected && best?.id === selected.id && best.revision === selected.revision;
  const ownTeam = (
    <Button
      component={Link}
      href={note ? notePath(product.id, note.id) : '/products/' + product.id}
    >
      Continue with my team
    </Button>
  );
  const summary = (
    <>
      <Stack direction="row" justifyContent="space-between" alignItems="center">
        <Typography variant="h4">Service brief</Typography>
        <Button startIcon={<IconEdit size={16} />} disabled={sending} onClick={() => change({})}>
          Edit brief
        </Button>
      </Stack>
      <Typography fontWeight={650}>{serviceNames}</Typography>
      <Typography>{need.outcome}</Typography>
      <Box>
        <Caption>How to verify</Caption>
        <Typography>{need.proof}</Typography>
      </Box>
      {need.stack && (
        <Box>
          <Caption>Stack</Caption>
          <Typography>{need.stack}</Typography>
        </Box>
      )}
      <Box>
        <Caption>Delivery by</Caption>
        <Typography>{displayDate(need.due)}</Typography>
      </Box>
      <Box>
        <Caption>Budget</Caption>
        <Typography>
          {need.budget ? price(need.budget, need.currency) : 'Quote in ' + need.currency}
        </Typography>
      </Box>
      {fixService && <Tick>Assignment includes a verification task.</Tick>}
      {ownTeam}
    </>
  );
  if (requested && match.isFetching && !sending)
    return (
      <Sheet aside={summary}>
        <LinearProgress />
        <Caption>Checking current availability...</Caption>
      </Sheet>
    );
  if (requested && !match.error && match.data)
    return (
      <Sheet aside={summary}>
        {best ? (
          <>
            <Stack direction="row" alignItems="center" flexWrap="wrap" gap={1}>
              <Typography variant="h3">Who can help?</Typography>
              {index === 0 && <Chip label="Best fit" size="small" color="success" />}
            </Stack>
            <Profile match={best} />
            {selectedIsCurrent ? (
              <Stack spacing={1.25} role="region" aria-label="Share brief">
                <Typography variant="h4">Request a quote from {selected.name}</Typography>
                <Caption>
                  {selected.lead} will see the brief, services, stack, verification criteria,
                  deadline and budget. No workspace or repository access.
                </Caption>
                <Trouble error={save.error} />
                <Button
                  disabled={sending}
                  variant="contained"
                  onClick={() =>
                    save.mutate({
                      path: 'requests',
                      data: {
                        id: command,
                        provider: selected.id,
                        revision: selected.revision,
                        need,
                        fixService,
                      },
                    })
                  }
                >
                  Send brief
                </Button>
                <Button disabled={sending} onClick={() => choose(undefined)}>
                  Back to comparison
                </Button>
              </Stack>
            ) : (
              <>
                <Button variant="contained" onClick={() => choose(best)}>
                  Choose {best.name}
                </Button>
                {match.data.length > 1 && (
                  <details>
                    <summary>
                      Compare {match.data.length - 1}{' '}
                      {match.data.length === 2 ? 'alternative' : 'alternatives'}
                    </summary>
                    {match.data.map((m, i) =>
                      i === index ? null : (
                        <Stack
                          gap={1.25}
                          key={m.id}
                          sx={{ mt: 2, pt: 2, borderTop: 1, borderColor: 'divider' }}
                        >
                          <Identity person={m} />
                          <Caption>{m.skills}</Caption>
                          <Availability person={m} />
                          <Button
                            onClick={() => {
                              show(m.id);
                              window.scrollTo({ top: 0 });
                            }}
                            variant="outlined"
                          >
                            View {m.name}
                          </Button>
                        </Stack>
                      )
                    )}
                  </details>
                )}
              </>
            )}
          </>
        ) : (
          <>
            <Typography variant="h3">No available match for this brief</Typography>
            <Typography>
              Keep the work with your team or adjust the scope, budget or deadline.
            </Typography>
            <Button
              variant="outlined"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(
                    [serviceNames, need.outcome, need.proof, need.stack, need.due].join('\n')
                  );
                  copy(true);
                } catch {
                  copy(false);
                }
              }}
            >
              {copied ? 'Copied' : 'Copy brief'}
            </Button>
          </>
        )}
        {!selectedIsCurrent && (
          <ShareCheck me={me} need={need} preset={preset?.id} fixService={fixService} />
        )}
      </Sheet>
    );
  return (
    <Sheet
      aside={
        <>
          <IconListCheck size={28} />
          <Typography variant="h3">{note ? 'From your finding' : 'What you need'}</Typography>
          <Typography fontWeight={600}>{note?.title || product.name}</Typography>
          {serviceNames && <Tick>{serviceNames}</Tick>}
          {need.outcome && <Tick>{need.outcome}</Tick>}
          {need.proof && (
            <Box>
              <Caption>Proof of delivery</Caption>
              <Typography>{need.proof}</Typography>
            </Box>
          )}
          <Caption>
            {displayDate(need.due || date())} ·{' '}
            {need.budget ? price(need.budget, need.currency) : 'Quote in ' + need.currency}
          </Caption>
          {ownTeam}
          {!note && !service && !need.outcome && !need.proof && !need.services.length && (
            <Button component={Link} href="/experts?view=knowledge">
              Browse release checks
            </Button>
          )}
        </>
      }
    >
      <Stack
        component="form"
        spacing={2}
        onSubmit={e => {
          e.preventDefault();
          choose(undefined);
          if (ready) {
            if (requested) void match.refetch();
            else setRequested(true);
          }
        }}
      >
        {note && (
          <Alert icon={<IconBriefcase size={18} />} severity="info">
            {note.title}
          </Alert>
        )}
        <Typography variant="h4">Service brief</Typography>
        {preset && <Caption>Release check: {preset.title}</Caption>}
        <Services
          choices={me.services}
          value={need.services}
          change={services => change({ services })}
        />
        {fixService && (
          <Caption>
            After you agree to a quote, the fix and its verification will be tracked under{' '}
            {me.services.find(s => s.id === fixService)?.name}.
          </Caption>
        )}
        <TextField
          label="Desired outcome"
          required
          multiline
          minRows={2}
          inputProps={{ maxLength: 800 }}
          value={need.outcome}
          onChange={e => change({ outcome: e.target.value })}
        />
        <TextField
          label="How to verify"
          required
          multiline
          minRows={2}
          inputProps={{ maxLength: 500 }}
          value={need.proof}
          onChange={e => change({ proof: e.target.value })}
        />
        <TextField
          label="Stack or specialist skills"
          value={need.stack}
          inputProps={{ maxLength: 300 }}
          onChange={e => change({ stack: e.target.value })}
        />
        <Pair>
          <TextField
            required
            label="Delivery by"
            type="date"
            InputLabelProps={{ shrink: true }}
            value={need.due}
            inputProps={{ min: date() }}
            onChange={e => change({ due: e.target.value })}
          />
          <Money
            label="Budget limit"
            value={need.budget}
            currency={need.currency}
            select={currency => change({ currency })}
            change={budget => change({ budget })}
          />
        </Pair>
        {assist && (
          <Button disabled={!ready || advice.isPending} onClick={() => advice.mutate()}>
            Check this brief with LoomAI
          </Button>
        )}
        {advice.data && (
          <Alert severity="info">
            {advice.data.assisted ? 'LoomAI focus' : 'Local checklist'}
            {advice.data.questions.map(q => (
              <Typography key={q.question}>{q.question}</Typography>
            ))}
          </Alert>
        )}
        <Trouble error={advice.error} />
        {requested && <Trouble error={match.error} />}
        <Button
          disabled={!ready || match.isFetching || sending}
          type="submit"
          variant="contained"
          endIcon={<IconArrowRight size={18} />}
        >
          Find a match
        </Button>
      </Stack>
    </Sheet>
  );
}

function Selection({ product, me, assist }: { product: Product; me: Me; assist: boolean }) {
  const params = useSearchParams() ?? new URLSearchParams();
  const id = params.get('finding');
  const { notes, loading } = useReviewNotes(id ? product.id : '', !!id);
  const note = notes.find(n => n.id === id);
  if (id && loading) return <Typography>Loading finding…</Typography>;
  if (id && !note)
    return (
      <Alert severity="warning">
        Finding unavailable. Return to the product to check its status.
      </Alert>
    );
  const service = (note && linked(note)?.service) || params.get('service');
  return (
    <Brief
      key={JSON.stringify([product.id, service, note?.id])}
      product={product}
      me={me}
      assist={assist}
      note={note}
      service={me.services.find(s => s.id === service)?.id}
    />
  );
}

export function Find({ me }: { me: Me }) {
  const options = useTalent<{ assistance: boolean; products: Product[] }>('products');
  const params = useSearchParams() ?? new URLSearchParams();
  const [selected, set] = useState(params.get('product') ?? '');
  const product =
    options.data?.products.find(p => p.id === selected) ??
    (!selected ? options.data?.products[0] : undefined);
  return (
    <Stack gap={2.5}>
      <Heading
        title="Find expert help"
        action={
          product && (
            <TextField
              select
              size="small"
              label="Product"
              sx={{ width: { xs: '100%', sm: 255 } }}
              value={product.id}
              disabled={params.has('finding')}
              onChange={e => set(e.target.value)}
            >
              {options.data?.products.map(p => (
                <MenuItem key={p.id} value={p.id}>
                  {p.name}
                </MenuItem>
              ))}
            </TextField>
          )
        }
      />
      <Trouble error={options.error} />
      {product ? (
        <>
          <Selection
            key={product.id + params.toString()}
            product={product}
            me={me}
            assist={!!options.data?.assistance}
          />
        </>
      ) : (
        !options.isLoading && (
          <Button component={Link} href="/products" sx={{ alignSelf: 'start' }}>
            Choose a product
          </Button>
        )
      )}
    </Stack>
  );
}
