'use client';

import { Alert, Button, Container, Stack, Typography } from '@mui/material';
import ChatOutlined from '@mui/icons-material/ChatOutlined';
import Script from 'next/script';
import { useEffect, useState } from 'react';
import { watchPrivateAdapter } from '@/features/platform/engage/privateAdapter';
import { reviewsFor } from '@/features/platform/technical/reviews';

export default function EngagePage() {
  const [loaded, setLoaded] = useState(false);
  const [state, setState] = useState<'connecting' | 'ready' | 'unavailable'>('connecting');
  const [headers, setHeaders] = useState<Record<string, string>>();
  const [product, setProduct] = useState<string>();

  useEffect(
    () =>
      watchPrivateAdapter((value, id) => {
        setHeaders(value);
        setProduct(id);
      }, () => {
        setHeaders(undefined);
        setProduct(undefined);
        setState('unavailable');
      }),
    []
  );

  useEffect(() => {
    if (!headers || !loaded) return;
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
      widget.open();
      setState('ready');
    } catch {
      setState('unavailable');
    }
    return () => widget.destroy();
  }, [headers, loaded]);

  return (
    <Container maxWidth="sm" sx={{ py: 6 }}>
      {headers && (
        <Script
          src="/assets/engage/max-mode-widget.iife.js"
          onReady={() => setLoaded(true)}
          onError={() => setState('unavailable')}
        />
      )}
      <Stack component="main" spacing={2} alignItems="flex-start">
        <Typography variant="h2" component="h1">
          Product conversation
        </Typography>
        {state === 'unavailable' ? (
          <Alert severity="warning">
            This private conversation is unavailable. Check your sign-in and try again.
          </Alert>
        ) : (
          <Button
            startIcon={<ChatOutlined />}
            variant="contained"
            disabled={state !== 'ready'}
            onClick={() => window.MaxMode?.open()}
          >
            {state === 'ready' ? 'Open conversation' : 'Connecting...'}
          </Button>
        )}
        {product && <Button href={reviewsFor(product).list()}>Open product findings</Button>}
        <Button href="/dashboard">Back to dashboard</Button>
      </Stack>
    </Container>
  );
}
