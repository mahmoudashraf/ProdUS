'use client';

import { IconMaximize, IconMinimize, IconSparkles, IconX } from '@tabler/icons-react';
import { SendOutlined } from '@mui/icons-material';
import {
  Box,
  Dialog,
  Tooltip,
  Button,
  CircularProgress,
  IconButton,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import { useMutation } from '@tanstack/react-query';
import { FormEvent, useEffect, useMemo, useRef, useState } from 'react';

import { postJson } from './api';
import OwnerWorkspaceChatMessages, { type FixedChatMessage } from './OwnerWorkspaceChatMessages';
import type { WidgetStatus } from './loomAIMaxModeWidgetRuntime';
import { errorMessageFromUnknown } from './PlatformComponents';
import type { AssistantContext, AssistantQueryResponse } from './types';

interface IOwnerWorkspaceFixedChatDockProps {
  conversationId: string;
  requestContext: Record<string, unknown>;
  mode: string;
  position: string;
  starterPrompts: string[];
  fullChatStatus: WidgetStatus;
  onOpenFullChat: () => boolean;
}

const answerText = (response?: AssistantQueryResponse) =>
  response?.safeSummary || response?.answer || 'LoomAI returned an empty answer for this request.';

const fixedChatPrompt = (prompt: string) =>
  `
Answer directly inside the ProdUS product workspace.
Use the supplied product, launch, service, scanner, evidence, AI opportunities, and page context as the source of truth.
This fixed chat is read-only. Do not create, update, execute, prepare, or call app actions.
If a fact is missing, state the unknown plainly and continue with the best evidence-backed recommendation.
Keep the answer practical for a startup, MVP, prototype, or product owner.

${prompt}
`.trim();

const stringValue = (value: unknown) =>
  typeof value === 'string' && value.trim() ? value.trim() : undefined;

const toAssistantContext = (requestContext: Record<string, unknown>): AssistantContext => ({
  pageType: stringValue(requestContext.pageType) || 'product-workspace-fixed-chat',
  productId: stringValue(requestContext.productId),
  packageId: stringValue(requestContext.packageId),
  workspaceId: stringValue(requestContext.workspaceId),
  milestoneId: stringValue(requestContext.milestoneId),
  findingId: stringValue(requestContext.findingId),
  vectorSpaces: ['service-module', 'package-template'],
  pageContext: requestContext,
});

export default function OwnerWorkspaceFixedChatDock({
  conversationId,
  requestContext,
  mode,
  position,
  starterPrompts,
  fullChatStatus,
  onOpenFullChat,
}: IOwnerWorkspaceFixedChatDockProps) {
  const [maximized, maximize] = useState(false);
  const inOpportunities = requestContext.workspaceArea === 'ai';
  const subject =
    stringValue(requestContext.opportunityTitle) || stringValue(requestContext.productName);
  const [expanded, setExpanded] = useState(false);
  const [input, setInput] = useState('');
  const [messages, setMessages] = useState<FixedChatMessage[]>([
    {
      id: 'welcome',
      role: 'assistant',
      text: 'Ask about this product, blockers, services, AI opportunities, or what to do next. I can read this page context but I cannot change records.',
    },
  ]);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const close = () => {
    maximize(false);
    setExpanded(false);
  };
  useEffect(() => {
    if (!expanded) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (maximized) maximize(false);
        else setExpanded(false);
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [expanded, maximized]);
  const assistantContext = useMemo(() => toAssistantContext(requestContext), [requestContext]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ block: 'nearest' });
  }, [messages.length, expanded, maximized]);

  const chatQuery = useMutation({
    mutationFn: (query: string) =>
      postJson<
        AssistantQueryResponse,
        {
          conversationId: string;
          query: string;
          mode: string;
          position: string;
          context: AssistantContext;
        }
      >('/ai/assistant/query', {
        conversationId,
        query: fixedChatPrompt(query),
        mode,
        position,
        context: assistantContext,
      }),
    onSuccess: response => {
      setMessages(current => [
        ...current,
        {
          id: `assistant-${Date.now()}`,
          role: 'assistant',
          text: answerText(response),
          response,
          error:
            response.provider !== 'LOOMAI' ||
            response.mode === 'FALLBACK' ||
            response.success === false ||
            !!response.fallbackReason ||
            !(response.answer || response.safeSummary)?.trim(),
        },
      ]);
    },
    onError: error => {
      setMessages(current => [
        ...current,
        {
          id: `assistant-error-${Date.now()}`,
          role: 'assistant',
          text: errorMessageFromUnknown(error, 'The live AI chat request failed.'),
          error: true,
        },
      ]);
    },
  });

  const sendPrompt = (prompt: string) => {
    const cleanPrompt = prompt.trim();
    if (!cleanPrompt || chatQuery.isPending) return;
    setExpanded(true);
    setMessages(current => [
      ...current,
      {
        id: `user-${Date.now()}`,
        role: 'user',
        text: cleanPrompt,
      },
    ]);
    setInput('');
    chatQuery.mutate(cleanPrompt);
  };

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    sendPrompt(input);
  };

  const openMax = () => {
    if (maximized) {
      maximize(false);
      return;
    }
    if (fullChatStatus === 'ready' && onOpenFullChat()) {
      setExpanded(false);
      return;
    }
    setExpanded(true);
    maximize(true);
  };
  const maxButton = (
    <Tooltip title={maximized ? 'Return to dock' : 'Open LoomAI in Max mode'}>
      <Button
        aria-label={maximized ? 'Return to dock' : 'Open LoomAI in Max mode'}
        startIcon={maximized ? <IconMinimize size={17} /> : <IconMaximize size={17} />}
        onClick={openMax}
        color="inherit"
        sx={{ minHeight: 44, flexShrink: 0, px: 1.5 }}
      >
        {maximized ? 'Restore' : 'MAX'}
      </Button>
    </Tooltip>
  );
  const content = (
    <Box
      sx={{
        display: 'flex',
        flexDirection: 'column',
        height: maximized ? '100dvh' : 'auto',
        maxHeight: maximized ? '100dvh' : 'min(80dvh,620px)',
        borderRadius: maximized ? 0 : 2,
        border: maximized ? 0 : 1,
        borderColor: 'divider',
        width: '100%',
        maxWidth: maximized ? 900 : 'none',
        mx: 'auto',
        bgcolor: 'background.paper',
        boxShadow: maximized ? 'none' : '0 5px 24px rgba(30,25,75,.13)',
        overflow: 'hidden',
        p: maximized ? { xs: 1.25, sm: 3 } : { xs: 0.7, sm: 0.85 },
      }}
    >
      {expanded && (
        <Stack spacing={1.1} sx={{ mb: 1, flex: '1 1 auto', overflowY: 'auto', minHeight: 0 }}>
          <Stack direction="row" alignItems="center" px={1} gap={1}>
            <Box minWidth={0} flex={1}>
              <Typography variant={maximized ? 'h3' : 'h5'}>Ask LoomAI</Typography>
              <Typography variant="body2" noWrap color="text.secondary">
                {subject}
              </Typography>
            </Box>
            <Tooltip title="Close chat">
              <IconButton aria-label="Close chat" onClick={close}>
                <IconX size={20} />
              </IconButton>
            </Tooltip>
          </Stack>
          <Stack
            spacing={0.85}
            sx={{
              flex: maximized ? 1 : '0 1 auto',
              pt: maximized ? 2 : 0,
              maxHeight: maximized ? 'none' : { xs: 230, sm: 300 },
              minHeight: 80,
              overflowY: 'auto',
              pr: 0.25,
              overflowWrap: 'anywhere',
            }}
          >
            <OwnerWorkspaceChatMessages messages={messages} inOpportunities={inOpportunities} />
            {chatQuery.isPending && (
              <Stack direction="row" spacing={1} alignItems="center" sx={{ px: 0.5, py: 0.25 }}>
                <CircularProgress size={16} />
                <Typography variant="caption" color="text.secondary">
                  Asking LoomAI with this product context...
                </Typography>
              </Stack>
            )}
            <div ref={messagesEndRef} />
          </Stack>

          <Stack
            direction="row"
            spacing={0.65}
            flexWrap="wrap"
            useFlexGap
            sx={{ display: { xs: inOpportunities ? 'flex' : 'none', sm: 'flex' } }}
          >
            {starterPrompts.slice(0, inOpportunities ? 2 : 3).map(prompt => (
              <Button
                key={prompt}
                size="small"
                variant="outlined"
                disabled={chatQuery.isPending}
                onClick={() => sendPrompt(prompt)}
                sx={{ minHeight: 30, px: 1, fontSize: 12 }}
              >
                {prompt}
              </Button>
            ))}
          </Stack>
        </Stack>
      )}

      {!expanded && inOpportunities ? (
        <Stack direction="row" alignItems="center">
          <Button
            startIcon={<IconSparkles size={18} />}
            onClick={() => setExpanded(true)}
            sx={{ flex: 1, justifyContent: 'flex-start', px: 2, minHeight: 44 }}
            color="inherit"
          >
            Ask LoomAI
          </Button>
          {maxButton}
        </Stack>
      ) : (
        <Box component="form" onSubmit={submit}>
          <Stack direction="row" spacing={1} alignItems="flex-end">
            <TextField
              fullWidth
              multiline
              autoFocus={inOpportunities && expanded}
              minRows={1}
              maxRows={4}
              value={input}
              placeholder="Ask LoomAI…"
              onClick={() => setExpanded(true)}
              onFocus={() => setExpanded(true)}
              onChange={event => setInput(event.target.value)}
              disabled={chatQuery.isPending}
              inputProps={{ 'aria-label': 'Ask ProdUS AI' }}
              sx={{
                minWidth: 0,
                flex: '1 1 auto',
                '& .MuiOutlinedInput-root': {
                  minHeight: { xs: 48, sm: 52 },
                  alignItems: 'center',
                  borderRadius: 2.3,
                  bgcolor: '#fff',
                  boxShadow: 'inset 0 1px 8px rgba(15, 23, 42, 0.06)',
                  '& fieldset': { borderColor: '#dbe4f0' },
                },
                '& textarea': {
                  lineHeight: 1.55,
                  fontSize: { xs: 15, sm: 16 },
                },
              }}
            />
            {maxButton}
            <IconButton
              type="submit"
              disabled={!input.trim() || chatQuery.isPending}
              aria-label="Send ProdUS AI chat message"
              sx={{
                flex: '0 0 auto',
                width: { xs: 48, sm: 52 },
                height: { xs: 48, sm: 52 },
                borderRadius: 2,
                color: '#fff',
                bgcolor: '#8fb2f4',
                '&:hover': { bgcolor: '#6f97e8' },
                '&.Mui-disabled': {
                  color: '#fff',
                  bgcolor: '#a7bff4',
                  opacity: 0.72,
                },
              }}
            >
              <SendOutlined />
            </IconButton>
          </Stack>
        </Box>
      )}
    </Box>
  );
  if (maximized)
    return (
      <Dialog open fullScreen aria-label="LoomAI conversation">
        {content}
      </Dialog>
    );
  return (
    <Box
      data-testid="owner-workspace-fixed-chat-window"
      aria-label="ProdUS AI"
      sx={{
        position: 'fixed',
        left: '50%',
        bottom: { xs: 8, sm: 14 },
        width: inOpportunities
          ? 'min(54rem, calc(100vw - 16px))'
          : 'min(72rem, calc(100vw - 16px))',
        transform: 'translateX(-50%)',
        zIndex: t => t.zIndex.appBar,
      }}
    >
      {content}
    </Box>
  );
}
