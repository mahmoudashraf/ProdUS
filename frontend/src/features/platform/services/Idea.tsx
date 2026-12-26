import { Box, Button, Stack, Typography } from '@mui/material';
import {
  IconArrowRight,
  IconBriefcase,
  IconChartPie,
  IconUsers,
  IconScale,
} from '@tabler/icons-react';
import { useSearchParams } from 'next/navigation';

import { roleFor, estimate, outcomes, type Context } from '../journey/journey';
import { matching } from '../journey/Support';
import { Focus, Row, Split } from '../technical/ReviewLayout';

const topics = [
  {
    role: 'Business analyst',
    title: 'Understand your customers',
    step: 'fact:demand',
    icon: IconUsers,
  },
  {
    role: 'Market researcher',
    title: 'Compare competitors',
    step: 'fact:alternative',
    icon: IconScale,
  },
  { role: 'Business developer', title: 'Choose how to sell', step: 'guide', icon: IconBriefcase },
  {
    role: 'Operations specialist',
    title: 'Plan customer support',
    step: 'fact:operations',
    icon: IconChartPie,
  },
];

export default function IdeaServices({
  j,
  go,
  ask,
}: Pick<Context, 'j' | 'go'> & { ask: (role: string) => void }) {
  const topic = useSearchParams()?.get('topic');
  const first =
    topics.find(t => t.step === topic) ||
    topics.find(t => t.role === roleFor(j, 'home')) ||
    topics[0]!;
  const offer = j.flags.help && matching(j.offers, first.role)[0];
  return (
    <Split
      aside={
        <>
          <Typography variant="h4">Your idea</Typography>
          <Typography>
            Explore a business question on your own or ask for an estimate. No repository needed.
          </Typography>
          {!!j.briefs?.length && (
            <Button onClick={() => go('responses')}>Requests &amp; quotes</Button>
          )}
          {j.flags.help && (
            <Button variant="outlined" onClick={() => go('help')}>
              Ask a different question
            </Button>
          )}
        </>
      }
    >
      <Focus
        kicker={
          <>
            <IconBriefcase size={18} /> For your idea
          </>
        }
        title={first.title}
      >
        <Typography>{outcomes[first.role]}</Typography>
        {j.flags.help && (
          <Typography fontWeight={600}>
            {first.role} ·{' '}
            {offer
              ? offer.name + ' · ' + estimate(offer) + ' · ' + offer.window
              : 'No current estimate'}
          </Typography>
        )}
        <Stack direction="row" flexWrap="wrap" gap={1}>
          <Button variant="contained" onClick={() => go(first.step)}>
            Do it myself
          </Button>
          {j.flags.help && (
            <Button onClick={() => ask(first.role)} endIcon={<IconArrowRight size={16} />}>
              Find help
            </Button>
          )}
        </Stack>
      </Focus>
      <Box>
        {topics
          .filter(t => t !== first)
          .map(t => {
            const o = j.flags.help && matching(j.offers, t.role)[0];
            return (
              <Row
                key={t.role}
                icon={<t.icon size={20} />}
                title={t.title}
                hint={
                  j.flags.help
                    ? t.role +
                      (o ? ' · ' + estimate(o) + ' · ' + o.window : ' · No current estimate')
                    : outcomes[t.role]
                }
                href={'/journey?step=services&topic=' + encodeURIComponent(t.step)}
              />
            );
          })}
      </Box>
    </Split>
  );
}
