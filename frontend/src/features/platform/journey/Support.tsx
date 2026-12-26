import {
  Alert,
  Box,
  Button,
  Checkbox,
  FormControlLabel,
  Stack,
  TextField,
  MenuItem,
  Typography,
} from '@mui/material';
import { useState } from 'react';

import { Split } from '../technical/ReviewLayout';

import { Form } from './Controls';
import {
  last,
  money,
  roles,
  estimate,
  roleFor,
  outcomes,
  stepForHelp,
  today,
  type Context,
  type Offer,
  type Brief,
} from './journey';
import { Replies } from './Replies';
export function OfferSummary({ offer: o, showName = true }: { offer: Offer; showName?: boolean }) {
  return (
    <Stack spacing={0.8}>
      <Typography variant="body2" color="text.secondary">
        Specialist consultation
      </Typography>
      {showName && <Typography variant="h4">{o.name}</Typography>}
      <Typography color="text.secondary">
        {o.role} · {o.language} · {o.timezone} · {o.availability.toLowerCase()}
      </Typography>
      <Typography>{o.deliverable}</Typography>
      <Typography fontWeight={600}>{estimate(o)}</Typography>
      <Typography variant="body2">
        {o.basis === 'hourly'
          ? o.minMinutes +
            ' to ' +
            o.maxMinutes +
            ' min at ' +
            money(o.rate, o.currency) +
            '/hour. '
          : ''}
        {o.basis !== 'quote' ? 'Includes fees of ' + money(o.fees, o.currency) + '. ' : ''}
        {o.terms}
      </Typography>
      <Typography variant="body2">
        {o.window} · Valid through {o.valid} · Updated {new Date(o.updated).toLocaleDateString()}
      </Typography>
    </Stack>
  );
}
export function matching(offers: Offer[] | undefined, role: string) {
  const rank: Record<string, number> = { fixed: 0, hourly: 1, quote: 2 };
  return (
    offers
      ?.filter(
        o =>
          o.role === role && o.valid >= today() && ['AVAILABLE', 'LIMITED'].includes(o.availability)
      )
      .sort(
        (a, b) =>
          Number(a.availability !== 'AVAILABLE') - Number(b.availability !== 'AVAILABLE') ||
          (rank[a.basis] ?? 3) - (rank[b.basis] ?? 3)
      ) || []
  );
}
export function SupportHint({ j, page, go, question, source, proofTarget }: Context & { question: string }) {
  const role = roleFor(j, page, question || undefined, source?.version, proofTarget);
  const match = matching(j.offers, role)[0];
  const reply = j.briefs?.find(
    b =>
      (page === 'home' || b.brief.step === stepForHelp(page)) &&
      !['declined', 'cancelled', 'reviewed'].includes(b.state)
  );
  if (!j.flags.help) return null;
  return (
    <Stack
      spacing={1.25}
      alignItems="flex-start"
      sx={{
        borderLeft: 3,
        borderColor: 'primary.main',
        bgcolor: 'action.hover',
        borderRadius: 1,
        p: { xs: 1.5, md: 2.5 },
      }}
    >
      <Typography variant="subtitle1" color="text.secondary">
        {reply ? 'Your request' : 'Who can help?'}
      </Typography>
      {reply ? (
        <>
          <Typography>
            {reply.brief.offer?.name || 'Your colleague'} · {reply.state}
          </Typography>
          <Button onClick={() => go('responses')}>Review request</Button>
        </>
      ) : (
        <>
          {match ? (
            <>
              <Stack>
                <Typography fontWeight={700}>{match.name}</Typography>
                <Typography color="text.secondary">{role}</Typography>
              </Stack>
              <Typography>{match.deliverable}</Typography>
              <Typography fontWeight={600}>{estimate(match)}</Typography>
              <Typography variant="body2">
                {match.availability === 'LIMITED' && 'Limited availability · '}
                {match.window} · {match.mode === 'lead' ? 'Expert-led' : 'Review together'}
              </Typography>
            </>
          ) : (
            <>
              <Typography fontWeight={600}>{role}</Typography>
              <Typography
                sx={{ display: { xs: page === 'decision' ? 'none' : 'block', md: 'block' } }}
              >
                {outcomes[role]}
              </Typography>
              <Typography color="text.secondary">No current offer. Quote needed.</Typography>
            </>
          )}
          <Button variant="outlined" onClick={() => go('help')}>
            See help options
          </Button>
        </>
      )}
    </Stack>
  );
}
type Selection = { role: string; style: string; selected: string };
export function Support({
  j,
  page,
  go,
  save,
  busy,
  origin = 'home',
  question,
  findingTitle,
  selection,
  select,
  requestedOffer = '',
  revision = '',
  replyId = '',
}: Context & {
  question: string;
  findingTitle?: string;
  selection: Selection;
  requestedOffer?: string;
  revision?: string;
  replyId?: string;
  select: (s: Selection) => void;
}) {
  const step = stepForHelp(origin === 'fact:recovery' ? origin : origin.split(':')[0] || 'home');
  const chosen =
    requestedOffer && !selection.role
      ? j.offers?.find(o => o.recipient === requestedOffer && String(o.revision) === revision)
      : undefined;
  const role =
    selection.role ||
    chosen?.role ||
    roleFor(
      j,
      ['followup', 'alternative', 'demand'].includes(origin) ? origin : step,
      question || undefined,
      origin.startsWith('plan:') ? Number(origin.split(':')[1]) : undefined,
      origin.startsWith('proof:') ? origin.slice(6) : undefined
    );
  const style = selection.style || chosen?.mode || matching(j.offers, role)[0]?.mode || 'review';
  const selected = selection.selected || chosen?.recipient;
  const [language, setLanguage] = useState('');
  const [budget, setBudget] = useState('');
  const [currency, setCurrency] = useState('USD');
  const options = matching(j.offers, role).filter(o => o.mode === style);
  const matches = options.filter(
    o =>
      (!language || o.language === language) &&
      (!budget ||
        (o.currency === currency && o.max != null && o.max <= Math.round(Number(budget) * 100)))
  );
  const offer = selected ? matches.find(o => o.recipient === selected) : matches[0];
  const team = style === 'colleague';
  const guide = last(j, 'guide');
  const [includeGuide, setIncludeGuide] = useState(false);
  const draft = last(j, 'brief');
  if (page === 'brief' && !draft)
    return <Alert severity="info">No request preview is available.</Alert>;
  if (page === 'brief' && draft) {
    const shared = draft.data.shared as Brief['brief'];
    return (
      <>
        <Typography variant="h4">For {String(draft.data.address)}</Typography>
        <Typography>{shared.question}</Typography>
        {shared.questions?.map((q, i) => (
          <Typography key={q}>
            {i + 1}. {q}
          </Typography>
        ))}
        <Typography>
          Requested: {shared.output} · Due {shared.due}
        </Typography>
        {shared.offer ? (
          <>
            <OfferSummary offer={shared.offer} />
            <Typography>Maximum: {money(shared.ceiling, shared.offer.currency)}</Typography>
            <Typography color="text.secondary">
              This limit is for the consultation, not the full service.
            </Typography>
          </>
        ) : (
          <Typography>No expert fee.</Typography>
        )}
        <Alert severity="info">
          Only this brief will be sent. No files, product access, bookings or payments.
        </Alert>
        <Button
          variant="contained"
          disabled={busy || !j.flags.help || j.version !== draft.version}
          onClick={() => save('send', { brief: draft.version }, 'responses')}
        >
          {shared.offer ? 'Send quote request' : 'Send brief'}
        </Button>
        <Button onClick={() => go('help')}>Revise request</Button>
      </>
    );
  }
  if (page === 'responses') return <Replies {...{ j, busy, save, go, replyId }} />;
  if (!j.flags.help) return <Alert severity="info">Consultations are unavailable.</Alert>;
  if (
    requestedOffer &&
    !selection.role &&
    (!chosen || !options.some(o => o.recipient === requestedOffer))
  )
    return (
      <Alert
        severity="warning"
        action={
          <Button onClick={() => select({ role, style: '', selected: '' })}>
            Compare other offers
          </Button>
        }
      >
        This offer changed or expired. No replacement has been selected.
      </Alert>
    );
  const filters = (
    <Stack gap={1.75}>
      <TextField
        select
        label="How would you like to work?"
        value={style}
        onChange={e => {
          select({ role, style: e.target.value, selected: '' });
          setBudget('');
          setLanguage('');
          setIncludeGuide(false);
        }}
      >
        <MenuItem value="review">Review together</MenuItem>
        <MenuItem value="lead">Let an expert lead</MenuItem>
        <MenuItem value="colleague">Use my team</MenuItem>
      </TextField>
      {!team && (
        <>
          <TextField
            select
            label="Who could help?"
            value={role}
            onChange={e => {
              select({ role: e.target.value, style: '', selected: '' });
              setBudget('');
              setLanguage('');
              setIncludeGuide(false);
            }}
          >
            {roles.map(r => (
              <MenuItem key={r} value={r}>
                {r}
              </MenuItem>
            ))}
          </TextField>
          {options.length > 1 && (
            <Stack spacing={2}>
              <TextField
                select
                label="Language"
                value={language}
                onChange={e => setLanguage(e.target.value)}
              >
                <MenuItem value="">Any language</MenuItem>
                {Array.from(new Set(options.map(o => o.language))).map(l => (
                  <MenuItem key={l} value={l}>
                    {l}
                  </MenuItem>
                ))}
              </TextField>
              <Stack direction="row" spacing={1}>
                <TextField
                  select
                  label="Currency"
                  value={currency}
                  onChange={e => setCurrency(e.target.value)}
                >
                  {['USD', 'GBP', 'EUR'].map(v => (
                    <MenuItem key={v} value={v}>
                      {v}
                    </MenuItem>
                  ))}
                </TextField>
                <TextField
                  label="Maximum estimate"
                  type="number"
                  value={budget}
                  onChange={e => setBudget(e.target.value)}
                  slotProps={{ htmlInput: { min: 0, step: 0.01 } }}
                />
              </Stack>
            </Stack>
          )}
          {selected && !offer && (
            <Button
              onClick={() => {
                setLanguage('');
                setBudget('');
                select({ role, style, selected: '' });
              }}
            >
              Reset specialist selection
            </Button>
          )}
          {matches.length > 1 && (
            <TextField
              select
              label="Compare specialists"
              value={offer?.recipient || ''}
              onChange={e => {
                select({ role, style, selected: e.target.value });
                setIncludeGuide(false);
              }}
            >
              {matches.map(m => (
                <MenuItem key={m.recipient} value={m.recipient}>
                  {m.name} · {estimate(m)}
                </MenuItem>
              ))}
            </TextField>
          )}
        </>
      )}
    </Stack>
  );
  const side = (
    <>
      {offer ? (
        <OfferSummary offer={offer} />
      ) : team ? (
        <Typography>Share your question with a colleague. No expert fee.</Typography>
      ) : null}
      {requestedOffer && offer ? (
        <Box component="details">
          <summary style={{ cursor: 'pointer', fontWeight: 600 }}>
            Change specialist or type of help
          </summary>
          <Box mt={2}>{filters}</Box>
        </Box>
      ) : null}
      <Button onClick={() => go(origin)}>Continue independently</Button>
    </>
  );
  return (
    <Split aside={side}>
      {findingTitle && (
        <Box>
          <Typography variant="body2" color="text.secondary">
            Private finding
          </Typography>
          <Typography fontWeight={600}>{findingTitle}</Typography>
        </Box>
      )}
      {(!requestedOffer || !offer) && filters}
      {offer && (
        <Box display={{ md: 'none' }}>
          <Typography fontWeight={600}>
            {offer.name} · {offer.role}
          </Typography>
          <Typography>
            {estimate(offer)} · {offer.window}
          </Typography>
        </Box>
      )}
      {!offer && !team && (
        <Stack spacing={1}>
          <Alert severity="info">
            No matching offer yet. Ask a colleague or continue independently.
          </Alert>
          <TextField
            multiline
            fullWidth
            label="Brief to copy"
            slotProps={{ input: { readOnly: true } }}
            value={[
              role,
              question || last(j, 'goal')?.data.goal,
              outcomes[role],
              'Please send your price and availability before starting.',
            ]
              .filter(Boolean)
              .join('\n')}
            onFocus={event => event.target.select()}
          />
        </Stack>
      )}
      {!j.id ? (
        <>
          <Typography>
            Save a private question before contacting anyone. A product isn’t required.
          </Typography>
          <Form
            fields={[['goal', 'Your private question', 'notes', question]]}
            action="Save and continue"
            busy={busy}
            submit={d =>
              save(
                'goal',
                {
                  audience: 'Not sure yet',
                  milestone: 'First customer',
                  constraints: 'Unknown',
                  geography: 'Unknown',
                  revision: j.product ? 'Current product' : 'Idea',
                  ...d,
                },
                'help'
              )
            }
          />
        </>
      ) : (
        (team || offer) && (
          <Form
            key={team ? 'team' : offer?.recipient}
            memoryKey={style + ':' + (offer?.recipient || 'team') + ':' + step}
            busy={busy}
            fields={[
              team
                ? ['email', 'Colleague’s ProdUS email', 'email']
                : ['ceiling', 'Maximum total (' + offer?.currency + ')', 'price'],
              [
                'question',
                'Question to share',
                'notes',
                origin === 'opportunity' || origin === 'services' || origin === 'technical'
                  ? question
                  : '',
              ],
              ['output', 'What do you want back?', 'notes', team ? '' : offer?.deliverable],
              ['due', 'Needed by', 'date'],
            ]}
            action="Preview what will be shared"
            submit={d =>
              save(
                'brief',
                {
                  ...d,
                  mode: style,
                  step,
                  ...(includeGuide && guide ? { guide: guide.version } : {}),
                  ...(team ? {} : { recipient: offer?.recipient, offer: offer?.revision }),
                },
                'brief'
              )
            }
          >
            {guide && origin !== 'technical' && (
              <FormControlLabel
                control={
                  <Checkbox checked={includeGuide} onChange={(_, on) => setIncludeGuide(on)} />
                }
                label="Include my saved interview questions"
              />
            )}
          </Form>
        )
      )}
    </Split>
  );
}
