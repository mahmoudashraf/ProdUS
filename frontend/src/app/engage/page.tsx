'use client';

import ChatOutlined from '@mui/icons-material/ChatOutlined';
import { Alert, Box, Button, Container, Divider, Stack, Typography } from '@mui/material';
import { IconArrowLeft, IconArrowRight, IconSparkles } from '@tabler/icons-react';
import Script from 'next/script';
import { useEffect, useState } from 'react';

import { engage, watchPrivateAdapter } from '@/features/platform/engage/privateAdapter';
import RepositoryChat from '@/features/platform/engage/RepositoryChat';
import { reviewsFor } from '@/features/platform/technical/reviews';

type History = {
  active: boolean;
  canStart: boolean;
  repositoryChat?: boolean;
  productName: string;
  turns: { question: string; answer: string; askedAt: string; answeredAt: string }[];
};

function Message({ text, time, owner = false }: { text: string; time: string; owner?: boolean }) {
  const date = new Date(time);
  return (
    <Stack
      component="article"
      spacing={1}
      sx={{ alignSelf: owner ? 'flex-end' : 'stretch', maxWidth: owner ? '92%' : '100%' }}
    >
      <Stack
        direction="row"
        spacing={1}
        alignItems="center"
        justifyContent={owner ? 'flex-end' : 'flex-start'}
      >
        {!owner && <IconSparkles size={20} />}
        <Typography fontWeight={600}>{owner ? 'You' : 'ProdUS AI'}</Typography>
        <Typography component="time" dateTime={time} variant="caption" color="text.secondary">
          {date.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}
        </Typography>
      </Stack>
      <Typography
        sx={{
          whiteSpace: 'pre-wrap',
          overflowWrap: 'anywhere',
          fontSize: 16,
          lineHeight: 1.65,
          ...(owner && { bgcolor: 'action.hover', borderRadius: '8px', p: 2 }),
        }}
      >
        {text}
      </Typography>
    </Stack>
  );
}

export default function EngagePage() {
  const [loaded, setLoaded] = useState(false);
  const [state, setState] = useState<'connecting' | 'ready' | 'unavailable'>('connecting');
  const [headers, setHeaders] = useState<Record<string, string>>();
  const [product, setProduct] = useState<string>();
  const [history, setHistory] = useState<History>();
  const [failed, setFailed] = useState(false);
  const [refresh, setRefresh] = useState(0);

  useEffect(
    () =>
      watchPrivateAdapter(
        (value, id) => {
          setHeaders(value);
          setProduct(id);
        },
        () => {
          setHeaders(undefined);
          setProduct(undefined);
          setHistory(undefined);
          setState('unavailable');
        }
      ),
    []
  );

  useEffect(() => {
    if (!headers) return;
    let current = true;
    setFailed(false);
    void engage<History>('/history', headers)
      .then(result => {
        if (current) setHistory(result);
      })
      .catch(() => {
        if (current) setFailed(true);
      });
    return () => {
      current = false;
    };
  }, [headers, refresh]);

  const allowWidget = !history?.repositoryChat && (history?.active || history?.canStart);
  const autoOpen = history?.active || history?.turns.length === 0;
  useEffect(() => {
    if (!headers || !loaded || !allowWidget) return;
    const widget = window.MaxMode;
    if (!widget) {
      setState('unavailable');
      return;
    }
    try {
      widget.init({
        integrationMode: 'backend-mediated-private-runtime',
        apiConfig: {
          chatBaseUrl: location.origin,
          fetchCredentials: 'include',
          defaultHeaders: headers,
          runtimeRoutes: {
            conversationMessageUrlTemplate:
              location.origin + '/api/engage/conversations/{conversationId}/messages',
          },
          specialistConversations: true,
          probeShellConfigOnOpen: false,
          runtimeAuth: { probeAuthContextOnOpen: false },
        },
        host: {
          assistantLabel: 'ProdUS AI',
          welcomeMessage:
            'What would you like to improve in your product? We can talk through a problem without reading your code. A repository review needs your approval first.',
          showUtilityPanel: false,
        },
        theme: { stylePreset: 'clarity' },
        features: {
          conversations: false,
          attachments: false,
          debug: false,
          cart: false,
          quickActions: false,
        },
      });
      if (autoOpen) widget.open();
      setState('ready');
    } catch {
      setState('unavailable');
    }
    return () => widget.destroy();
  }, [headers, loaded, allowWidget, autoOpen]);

  return (
    <Container maxWidth="md" sx={{ py: { xs: 2, sm: 5 }, maxWidth: '760px !important' }}>
      {headers && allowWidget && (
        <Script
          src="/assets/engage/max-mode-widget.iife.js"
          onReady={() => setLoaded(true)}
          onError={() => setState('unavailable')}
        />
      )}
      <Stack component="main" spacing={3}>
        <Box>
          <Button
            startIcon={<IconArrowLeft size={18} />}
            href={product ? '/products/' + product : '/dashboard'}
          >
            {history?.productName || (product ? 'Back to product' : 'Back to dashboard')}
          </Button>
          <Typography variant="h2" component="h1" sx={{ mt: 2 }}>
            Product conversation
          </Typography>
        </Box>
        <Divider />
        {history?.turns.map(turn => (
          <Stack key={turn.askedAt} spacing={3}>
            <Message text={turn.question} time={turn.askedAt} owner />
            <Message text={turn.answer} time={turn.answeredAt} />
          </Stack>
        ))}
        {state === 'unavailable' ? (
          <Alert severity="warning">
            This private conversation is unavailable. Check your sign-in and try again.
          </Alert>
        ) : failed ? (
          <Alert
            severity="warning"
            action={<Button onClick={() => setRefresh(n => n + 1)}>Retry</Button>}
          >
            Could not load the saved conversation.
          </Alert>
        ) : !history ? (
          <Typography role="status">Loading conversation...</Typography>
        ) : history.repositoryChat && headers ? (
          <RepositoryChat
            headers={headers}
            canStart={history.canStart}
            active={history.active}
            refreshHistory={() => setRefresh(n => n + 1)}
          />
        ) : !allowWidget && !history.turns.length ? (
          <Typography>No saved conversation yet.</Typography>
        ) : null}
        <Stack direction="row" flexWrap="wrap" gap={1}>
          {product && (
            <Button
              variant="outlined"
              endIcon={<IconArrowRight size={18} />}
              href={reviewsFor(product).list()}
            >
              Open product findings
            </Button>
          )}
          {allowWidget && state !== 'unavailable' && (
            <Button
              startIcon={<ChatOutlined />}
              variant="contained"
              disabled={state !== 'ready'}
              onClick={() => window.MaxMode?.open()}
            >
              {state === 'ready' ? 'Open chat' : 'Connecting...'}
            </Button>
          )}
        </Stack>
      </Stack>
    </Container>
  );
}
