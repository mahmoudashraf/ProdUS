import { Box, Button, Stack, Typography, Alert, Checkbox, FormControlLabel } from '@mui/material';
import { IconMessage, IconMail, IconUsers } from '@tabler/icons-react';
import Link from 'next/link';
import { useState } from 'react';

import { money, today } from '../journey/journey';
import { formatLabel } from '../platformTheme';
import { ReviewPage, Row, Next } from '../technical/ReviewLayout';
import type { QuoteProposal } from '../types';

import { contact } from './People';
import type { Flow } from './useServices';
export default function Quotes({ f }: { f: Flow }) {
  const consultations = f.journey?.briefs || [];
  const proposals = f.team.productProposals;
  return (
    <ReviewPage parent={f.url()} back="Services" title="Requests & quotes" sub={f.product.name}>
      {f.helpError && <Alert severity="warning">Consultation requests could not be loaded.</Alert>}
      {(f.help || !!consultations.length) && (
        <Box>
          <Stack
            direction="row"
            alignItems="center"
            justifyContent="space-between"
            gap={1}
            flexWrap="wrap"
            mb={1}
          >
            <Typography variant="h4">Consultations</Typography>
            {consultations.length > 0 ? (
              <Next href={contact(f, undefined, 'responses')}>Review replies</Next>
            ) : (
              <Next href={contact(f)}>Ask a specialist</Next>
            )}
          </Stack>
          {!consultations.length && (
            <Typography color="text.secondary">No requests sent yet.</Typography>
          )}
          {consultations.map(b => (
            <Row
              key={b.id}
              icon={<IconMail size={19} />}
              title={b.brief.offer?.name || 'Colleague'}
              href={contact(f, undefined, 'responses') + '&reply=' + encodeURIComponent(b.id)}
              hint={[
                b.brief.question,
                b.quote ? money(b.quote.total, b.quote.currency) : '',
                b.state === 'quoted' &&
                b.quote &&
                (b.quote.valid < today() || b.quote.due < today())
                  ? 'Expired'
                  : formatLabel(b.state),
              ]
                .filter(Boolean)
                .join(' · ')}
            />
          ))}
        </Box>
      )}
      <Box>
        <Typography variant="h4" mb={1}>
          Team proposals
        </Typography>
        {proposals.length ? (
          <Box
            sx={{
              display: 'grid',
              gridTemplateColumns: { xs: '1fr', md: 'repeat(2,minmax(0,1fr))' },
              gap: 2,
            }}
          >
            {proposals.map(p => (
              <Proposal
                key={[p.id, p.updatedAt, p.fixedPriceCents, p.platformFeeCents, p.scope].join(':')}
                p={p}
                f={f}
              />
            ))}
          </Box>
        ) : (
          <Typography color="text.secondary">No proposals for this product yet.</Typography>
        )}
      </Box>
      <Row icon={<IconUsers size={18} />} title="Browse people" href={f.url('team')} />
      <Row
        icon={<IconMessage size={18} />}
        title="Service plans and saved briefs"
        href={f.url('plan')}
      />
    </ReviewPage>
  );
}
function Proposal({ f, p }: { f: Flow; p: QuoteProposal }) {
  const [checked, set] = useState(false);
  return (
    <Stack
      id={'proposal-' + p.id}
      gap={1}
      sx={{ scrollMarginTop: 100, border: 1, borderColor: 'divider', borderRadius: '8px', p: 2 }}
    >
      <Typography fontWeight={600}>
        {p.team.name} · {formatLabel(p.status)}
      </Typography>
      <Typography>
        {p.packageInstance?.name} · {p.title}
      </Typography>
      <Typography variant="h3">
        {money(p.fixedPriceCents + p.platformFeeCents, p.currency)} {p.currency} · {p.timelineDays}{' '}
        {p.timelineDays === 1 ? 'day' : 'days'}
      </Typography>
      <Typography>
        Work: {money(p.fixedPriceCents, p.currency)} · Platform fee:{' '}
        {money(p.platformFeeCents, p.currency)}
      </Typography>
      <Typography>{p.scope}</Typography>
      {p.assumptions && (
        <Typography color="text.secondary">Assumptions: {p.assumptions}</Typography>
      )}
      {p.status === 'SUBMITTED' && (
        <>
          <FormControlLabel
            control={<Checkbox checked={checked} onChange={(_, v) => set(v)} />}
            label="I agree to this scope and price"
          />
          <Button
            variant="contained"
            disabled={!checked || f.team.isAcceptingProposal}
            onClick={() => f.team.onAcceptProposal(p.id)}
          >
            Accept proposal
          </Button>
        </>
      )}
      <Button component={Link} href={'/teams/' + p.team.id}>
        View team
      </Button>
    </Stack>
  );
}
