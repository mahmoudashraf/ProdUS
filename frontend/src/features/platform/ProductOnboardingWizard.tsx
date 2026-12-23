'use client';

import {
  ArrowBack,
  ArrowForward,
  GitHub,
  EditOutlined,
  FactCheckOutlined,
} from '@mui/icons-material';
import { Alert, Box, Button, Stack, Typography } from '@mui/material';
import NextLink from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';

import { useDecisions } from './home/useHomeData';
import { last } from './journey/journey';
import ConnectRepository, { type VerifiedRepository } from './onboarding/ConnectRepository';
import ProductDetailsStep from './onboarding/ProductDetailsStep';

export default function ProductOnboardingWizard() {
  const params = useSearchParams();
  const from = params?.get('from') || '';
  const fromIdea = from === 'idea';
  const { decisions, queries } = useDecisions([''], fromIdea);
  const idea = decisions[0];
  const pathname = usePathname();
  const router = useRouter();
  const [checked, setChecked] = useState<{
    repository: VerifiedRepository;
    origin: string;
    ideaVersion?: number;
    idea?: string;
  }>();
  const [expired, setExpired] = useState(false);
  const step = params?.get('step') || 'setup';
  const callback = params?.get('setup') || '';
  const go = (to: string, replace = false) => {
    const next = new URLSearchParams(params?.toString());
    next.delete('setup');
    next.set('step', to);
    const route = (pathname || '/products/new') + '?' + next;
    if (replace) router.replace(route);
    else router.push(route);
  };
  useEffect(() => {
    if (!checked) return;
    const timer = setTimeout(
      () => {
        setChecked(undefined);
        setExpired(true);
      },
      Math.max(0, checked.repository.expiresAt - Date.now())
    );
    return () => clearTimeout(timer);
  }, [checked]);
  const unavailable =
    fromIdea &&
    (!idea?.id ||
      idea.closed ||
      !idea.flags.drafts ||
      (checked && (idea.id !== checked.idea || idea.version !== checked.ideaVersion)));
  const details =
    checked &&
    checked.origin === from &&
    !callback &&
    ['details', 'review', 'analyze', 'ai-review'].includes(step);
  return (
    <Box sx={{ pb: 14, maxWidth: 1150, mx: 'auto', pt: { xs: 0, md: 2 } }}>
      {fromIdea && queries[0]?.isLoading ? (
        <Typography role="status">Loading your idea...</Typography>
      ) : unavailable ? (
        <Alert severity="warning" action={<Button href="/journey">Return to idea</Button>}>
          Your idea changed or could not be loaded. Check the latest version before connecting a
          product.
        </Alert>
      ) : details && checked ? (
        <ProductDetailsStep
          key={checked.repository.verification}
          repository={checked.repository}
          idea={
            checked.idea && checked.ideaVersion !== undefined
              ? { idea: checked.idea, ideaVersion: checked.ideaVersion }
              : undefined
          }
          step={step}
          go={go}
        />
      ) : (
        <Stack spacing={{ xs: 2, sm: 3.5 }} sx={{ maxWidth: 965, mx: 'auto' }}>
          <Box>
            <Button
              component={NextLink}
              href={
                fromIdea
                  ? '/journey'
                  : from === 'service-catalog'
                    ? '/services?view=templates'
                    : '/dashboard'
              }
              startIcon={<ArrowBack />}
            >
              {fromIdea
                ? 'Back to my idea'
                : from === 'service-catalog'
                  ? 'Back to services'
                  : 'Back to Home'}
            </Button>
          </Box>
          <Stack spacing={1}>
            <Typography variant="body2" color="text.secondary">
              Step 1 of 3
            </Typography>
            <Typography component="h1" variant="h2">
              {fromIdea ? 'Turn your idea into a product' : 'Connect your repository'}
            </Typography>
            <Typography color="text.secondary">
              {fromIdea
                ? 'Keep your business review and notes together with your code.'
                : 'Start with the GitHub repository for your prototype, MVP or live app.'}
            </Typography>
          </Stack>
          {expired && (
            <Alert severity="info">
              The connection check expired. Verify the repository again to continue.
            </Alert>
          )}
          <Box
            sx={{
              display: 'grid',
              gridTemplateColumns: { xs: 'minmax(0,1fr)', md: 'minmax(0,1.55fr) minmax(0,1fr)' },
              gap: { xs: 3, md: 6 },
              alignItems: 'start',
            }}
          >
            <Box
              sx={{
                bgcolor: 'background.paper',
                p: { xs: 2.25, sm: 3.5 },
                border: '1px solid',
                borderColor: 'divider',
                borderRadius: '8px',
              }}
            >
              <ConnectRepository
                returned={callback}
                from={from}
                onVerified={repository => {
                  setExpired(false);
                  setChecked({
                    repository,
                    origin: from,
                    ...(idea?.id ? { idea: idea.id, ideaVersion: idea.version } : {}),
                  });
                  go(
                    from === 'service-catalog' && params?.get('ai') === '1' ? 'analyze' : 'details'
                  );
                }}
              />
            </Box>
            <Stack spacing={2.5} sx={{ pt: { md: 2 }, overflowWrap: 'anywhere' }}>
              {fromIdea && idea && (
                <Box>
                  <Typography variant="subtitle2">Your idea</Typography>
                  <Typography>
                    {String(last(idea, 'goal')?.data.goal || 'Saved business review')}
                  </Typography>
                </Box>
              )}
              {(
                [
                  [
                    GitHub,
                    'Read-only access',
                    'Check the branch and latest commit. Your code stays unchanged.',
                  ],
                  [
                    EditOutlined,
                    'Confirm your details',
                    'Edit the name and description before creating your product.',
                  ],
                  [
                    FactCheckOutlined,
                    'Choose your reviews',
                    'Review your code, explore the business or do both. Nothing starts automatically.',
                  ],
                ] as const
              ).map(([Icon, title, detail]) => (
                <Stack key={title} direction="row" spacing={1.75}>
                  <Icon sx={{ mt: 0.2 }} />
                  <Box>
                    <Typography variant="h5" component="h2">
                      {title}
                    </Typography>
                    <Typography color="text.secondary" sx={{ mt: 0.5 }}>
                      {detail}
                    </Typography>
                  </Box>
                </Stack>
              ))}
              {!fromIdea && (
                <Button
                  component={NextLink}
                  href="/journey"
                  endIcon={<ArrowForward />}
                  sx={{ alignSelf: 'flex-start' }}
                >
                  No code yet? Explore an idea
                </Button>
              )}
            </Stack>
          </Box>
        </Stack>
      )}
    </Box>
  );
}
