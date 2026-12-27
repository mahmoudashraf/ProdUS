import { Box, Button, ButtonBase, MenuItem, Stack, TextField, Typography } from '@mui/material';
import {
  IconArrowRight,
  IconCheck,
  IconCopy,
  IconReportAnalytics,
  IconUserPlus,
} from '@tabler/icons-react';
import Link from 'next/link';
import { useSearchParams, useRouter } from 'next/navigation';
import { useState } from 'react';

import { Exchange } from './Exchange';
import { Caption } from './Fields';
import type { Me } from './model';
import { Heading } from './Network';
import { checkText, releaseCheck, releaseChecks } from './releaseChecks';

const path = (id: string) => '/experts?view=knowledge&check=' + id;

export function Knowledge({ me, owner }: { me: Me; owner: boolean }) {
  const section = useSearchParams()?.get('section') ?? 'checks';
  const links = [
    ['checks', 'Release checks'],
    ['questions', 'Questions'],
    ['examples', 'Examples'],
    ['mine', 'My posts'],
  ] as const;
  return (
    <>
      <Stack
        component="nav"
        aria-label="Knowledge collections"
        direction="row"
        flexWrap="wrap"
        gap={0.75}
      >
        {links.map(([id, title]) => (
          <Button
            key={id}
            component={Link}
            href={'/experts?view=knowledge&section=' + id}
            scroll={false}
            aria-current={id === section ? 'page' : undefined}
            sx={{
              minWidth: 0,
              px: 1.25,
              color: section === id ? 'primary.dark' : 'text.secondary',
              bgcolor: section === id ? 'action.selected' : 'transparent',
            }}
          >
            {title}
          </Button>
        ))}
      </Stack>
      {section === 'checks' ? (
        <Checks me={me} owner={owner} />
      ) : (
        <Exchange me={me} section={section} />
      )}
    </>
  );
}

function Checks({ me, owner }: { me: Me; owner: boolean }) {
  const current = releaseCheck(useSearchParams()?.get('check')) ?? releaseChecks[0]!;
  const router = useRouter();
  const [copied, setCopied] = useState<'done' | 'error'>();
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(checkText(current));
      setCopied('done');
    } catch {
      setCopied('error');
    }
  };
  return (
    <>
      <Heading title="Release checks" />
      <Stack direction={{ xs: 'column', md: 'row' }} gap={{ xs: 1.5, md: 3.5 }} alignItems="start">
        <Stack
          component="nav"
          aria-label="Release checks"
          sx={{ width: { xs: '100%', md: '33%' } }}
          gap={1}
        >
          <TextField
            select
            label="Choose a check"
            value={current.id}
            onChange={e => router.push(path(e.target.value), { scroll: false })}
            sx={{ display: { md: 'none' } }}
          >
            {releaseChecks.map(c => (
              <MenuItem key={c.id} value={c.id}>
                {c.title}
              </MenuItem>
            ))}
          </TextField>
          {releaseChecks.map(c => (
            <ButtonBase
              component={Link}
              key={c.id}
              href={path(c.id)}
              scroll={false}
              aria-current={current === c ? 'page' : undefined}
              sx={{
                display: { xs: 'none', md: 'flex' },
                justifyContent: 'start',
                textAlign: 'left',
                gap: 1.5,
                p: 1.25,
                borderRadius: 1,
                border: 1,
                borderColor: current === c ? 'primary.main' : 'transparent',
                bgcolor: current === c ? 'background.paper' : 'transparent',
                '&:hover': { bgcolor: 'action.hover' },
                '&:focus-visible': { outline: '2px solid currentColor' },
              }}
            >
              <Box
                component="img"
                alt=""
                src={'/assets/images/profile/' + c.image}
                sx={{
                  width: 68,
                  height: 68,
                  objectFit: 'cover',
                  objectPosition: '70% center',
                  borderRadius: 1,
                }}
              />
              <Box>
                <Typography fontWeight={650}>{c.title}</Typography>
                <Caption>{c.partner}</Caption>
              </Box>
            </ButtonBase>
          ))}
        </Stack>
        <Stack
          component="article"
          gap={2.5}
          minWidth={0}
          flex={1}
          sx={{
            bgcolor: 'background.paper',
            borderBlock: 1,
            borderColor: 'divider',
            p: { xs: 2, sm: 3 },
          }}
        >
          <Box>
            <Typography variant="h3" mb={1} sx={{ display: { xs: 'none', md: 'block' } }}>
              {current.title}
            </Typography>
            <Typography variant="h4" mb={1} sx={{ display: { md: 'none' } }}>
              {current.partner}
            </Typography>
            <Typography>{current.outcome}</Typography>
          </Box>
          <Stack component="ol" gap={2} sx={{ m: 0, p: 0 }}>
            {current.steps.map((step, i) => (
              <Stack component="li" direction="row" key={step} gap={1.5}>
                <Typography
                  component="span"
                  sx={{
                    fontWeight: 700,
                    color: 'primary.main',
                    border: 1,
                    borderRadius: '50%',
                    width: 26,
                    height: 26,
                    flexShrink: 0,
                    textAlign: 'center',
                    lineHeight: '24px',
                  }}
                >
                  {i + 1}
                </Typography>
                <Typography>{step}</Typography>
              </Stack>
            ))}
          </Stack>
          <Box sx={{ borderLeft: 3, borderColor: 'success.main', pl: 2 }}>
            <Stack direction="row" gap={1} alignItems="center" mb={0.75}>
              <IconReportAnalytics size={20} />
              <Typography variant="h4">Evidence to bring back</Typography>
            </Stack>
            <Typography>{current.proof}</Typography>
          </Box>
          <Stack direction="row" flexWrap="wrap" gap={1}>
            {owner && (
              <Button
                component={Link}
                href={'/experts?view=find&check=' + current.id}
                variant="contained"
                endIcon={<IconArrowRight size={16} />}
              >
                Use in brief
              </Button>
            )}
            {me.teams.length > 0 && (
              <Button
                component={Link}
                href={'/experts?view=teams&check=' + current.id}
                variant="outlined"
                startIcon={<IconUserPlus size={17} />}
              >
                Invite a teammate
              </Button>
            )}
            <Button
              onClick={copy}
              startIcon={copied === 'done' ? <IconCheck size={17} /> : <IconCopy size={17} />}
            >
              <span aria-live="polite">{copied === 'done' ? 'Copied' : 'Copy checklist'}</span>
            </Button>
          </Stack>
          {copied === 'error' && (
            <TextField
              multiline
              label="Checklist to copy"
              value={checkText(current)}
              InputProps={{ readOnly: true }}
              onFocus={e => e.target.select()}
            />
          )}
        </Stack>
      </Stack>
    </>
  );
}
