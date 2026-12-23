import { IconChevronRight, IconUsers, IconScale, IconChartPie } from '@tabler/icons-react';
import { ButtonBase, Stack, Typography } from '@mui/material';

import { capacity, inScope } from './Outcomes';
import { last, type Context } from './journey';

const topics = [
  [
    'demand',
    'Customers and market fit',
    'Who has this problem, and why would they pay?',
    IconUsers,
  ],
  [
    'alternative',
    'Competitors',
    'What do people use today? What would make them switch?',
    IconScale,
  ],
  ['costs', 'Running costs', 'Estimate monthly costs, revenue and support time.', IconChartPie],
] as const;

export default function BusinessTopics({ j, go }: Pick<Context, 'j' | 'go'>) {
  const version = last(j, 'goal')?.version ?? 0;
  return (
    <Stack>
      {topics.map(([key, title, prompt, Icon]) => {
        const costs = key === 'costs';
        const record = costs
          ? inScope(j, 'costs')
          : j.entries.findLast(
              e => e.kind === 'fact' && e.data.topic === key && e.version > version
            );
        const label = record
          ? costs
            ? capacity(record)
            : String(record.data.text) +
              (record.data.source ? ' · ' + String(record.data.source) : '')
          : prompt;
        const to = costs ? (record ? 'calculated' : 'costs') : key;
        return (
          <ButtonBase
            key={key}
            onClick={() => go(to)}
            sx={{
              textAlign: 'left',
              gap: 2,
              py: 2,
              px: { xs: 1, sm: 2 },
              borderBottom: 1,
              borderColor: 'divider',
              '&:hover,&:focus-visible': { bgcolor: 'action.hover' },
              '& svg': { flexShrink: 0 },
            }}
          >
            <Icon size={23} stroke={1.65} />
            <Stack component="span" spacing={0.5} sx={{ flex: 1, minWidth: 0 }}>
              <Typography component="span" variant="h5">
                {title}
              </Typography>
              <Typography
                component="span"
                color="text.secondary"
                sx={{
                  display: '-webkit-box',
                  WebkitLineClamp: 2,
                  WebkitBoxOrient: 'vertical',
                  overflow: 'hidden',
                }}
              >
                {label}
              </Typography>
            </Stack>
            <IconChevronRight size={19} />
          </ButtonBase>
        );
      })}
    </Stack>
  );
}
