import { Button, Box, Stack, Typography, Alert } from '@mui/material';
import { IconArrowLeft } from '@tabler/icons-react';
import { useState } from 'react';

import { ConsultationTotals } from './ConsultationTotals';
import { money, today, type Context } from './journey';
import { Reply } from './Reply';

export function Replies({
  j,
  replyId,
  busy,
  save,
  go,
}: { replyId: string } & Pick<Context, 'j' | 'busy' | 'save' | 'go'>) {
  const briefs = j.briefs || [];
  const [id, set] = useState(replyId);
  const b = briefs.find(v => v.id === id);
  if (b)
    return (
      <>
        <Button
          sx={{ alignSelf: 'flex-start' }}
          startIcon={<IconArrowLeft size={18} />}
          onClick={() => set('')}
        >
          All replies
        </Button>
        <Reply key={b.id + b.version} brief={b} j={j} busy={busy} save={save} />
        {!j.closed && j.flags.help && <Button onClick={() => go('help')}>Ask someone else</Button>}
      </>
    );
  return (
    <>
      {id && <Alert severity="warning">This request is no longer available.</Alert>}
      {!briefs.length ? (
        <Typography>No requests yet.</Typography>
      ) : (
        <>
          <ConsultationTotals briefs={briefs} />
          <Box
            sx={{
              display: 'grid',
              gridTemplateColumns: { xs: 'minmax(0,1fr)', md: 'repeat(2,minmax(0,1fr))' },
              gap: 2,
            }}
          >
            {briefs.map(b => {
              const q = b.quote;
              const expired = b.state === 'quoted' && q && (q.valid < today() || q.due < today());
              return (
                <Stack
                  key={b.id}
                  spacing={1.25}
                  sx={{ border: 1, borderColor: 'divider', p: 2.25, borderRadius: '8px' }}
                >
                  <Typography fontWeight={600} color={expired ? 'warning.dark' : 'text.secondary'}>
                    {expired ? 'Expired' : b.state.charAt(0).toUpperCase() + b.state.slice(1)}
                  </Typography>
                  <Typography variant="h3">{b.brief.offer?.name || 'Colleague'}</Typography>
                  <Typography>{b.brief.question}</Typography>
                  {q && (
                    <>
                      <Typography variant="h4">
                        {money(q.total, q.currency)} {q.currency}
                      </Typography>
                      <Typography>{q.scope}</Typography>
                      <Typography color="text.secondary">
                        Due {q.due} · Valid through {q.valid}
                      </Typography>
                    </>
                  )}
                  <Box flex={1} />
                  <Button variant="outlined" onClick={() => set(b.id)}>
                    {q ? 'Review quote' : 'Review request'}
                  </Button>
                </Stack>
              );
            })}
          </Box>
        </>
      )}
      {!j.closed && j.flags.help && <Button onClick={() => go('help')}>Ask someone else</Button>}
    </>
  );
}
