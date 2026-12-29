'use client';

import { SendOutlined, StopCircleOutlined } from '@mui/icons-material';
import { Alert, Button, IconButton, Stack, TextField, Tooltip, Typography } from '@mui/material';
import { useEffect, useRef, useState } from 'react';

import { engage } from './privateAdapter';

type Room = { conversationId: string; workId?: string };
type Work = {
  conversationId: string;
  workId: string;
  reviewStopped?: boolean;
  goal: {
    state: string;
    terminal?: boolean;
    reviewedByManager?: boolean;
    answer?: string;
    questions?: string[];
    requestRevision?: number;
    canResume?: boolean;
    nextAction?: string;
    assignments?: { execution: string; state: string }[];
  };
};
type Props = {
  headers: Record<string, string>;
  canStart: boolean;
  active: boolean;
  refreshHistory: () => void;
};

export default function RepositoryChat({ headers, canStart, active, refreshHistory }: Props) {
  const [room, setRoom] = useState<Room>();
  const [work, setWork] = useState<Work>();
  const [draft, setDraft] = useState('');
  const [question, setQuestion] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const sending = useRef(false);
  const latest = useRef<HTMLDivElement>(null);
  const mounted = useRef(false);
  const goal = work?.goal;
  const paused = goal?.canResume === true && !goal.terminal;
  const needsInput = paused && goal?.nextAction === 'ANSWER_AND_RESUME';
  const base = '/conversations/' + encodeURIComponent(room?.conversationId ?? '');
  const status = base + '/work/' + encodeURIComponent(room?.workId ?? '');
  const canWrite = room && !busy && !error && (room.workId ? needsInput : canStart);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  useEffect(() => {
    if (!active && !canStart) return;
    let current = true;
    void engage<Room>('/conversations', headers, {})
      .then(value => {
        if (current) setRoom(value);
      })
      .catch(() => {
        if (current) setError('Could not open chat. Check your sign-in and refresh.');
      });
    return () => {
      current = false;
    };
  }, [active, canStart, headers]);

  useEffect(() => {
    latest.current?.scrollIntoView?.({ block: 'nearest' });
  }, [question, notice, paused, error]);

  function receive(result: Work) {
    if (
      !room ||
      result.conversationId !== room.conversationId ||
      !result.workId ||
      (room.workId && room.workId !== result.workId) ||
      !result.goal
    ) {
      throw new Error('Unexpected conversation');
    }
    const next = result.goal;
    if (!next.terminal) {
      setRoom({ conversationId: room.conversationId, workId: result.workId });
      setWork(result);
      return;
    }
    setRoom({ conversationId: room.conversationId });
    setWork(undefined);
    if (next.state === 'COMPLETE' && next.reviewedByManager && next.answer) {
      setQuestion('');
      setNotice('');
      refreshHistory();
    } else {
      setNotice(
        next.state === 'CANCELLED'
          ? 'Request cancelled.'
          : result.reviewStopped
            ? 'The repository review stopped before it could finish.'
            : next.state === 'EXPIRED'
              ? 'The request timed out.'
              : 'No completed answer was received.'
      );
    }
  }

  // Only status reads repeat. A timeout on a write is not proof that it failed.
  useEffect(() => {
    if (!room?.workId || paused || busy || error) return;
    let current = true;
    const timer = setTimeout(
      () => {
        void engage<Work>(status, headers)
          .then(result => {
            if (current && !sending.current) receive(result);
          })
          .catch(() => {
            if (current && !sending.current)
              setError('Could not check progress. Refresh to reconnect.');
          });
      },
      work ? 1800 : 0
    );
    return () => {
      current = false;
      clearTimeout(timer);
    };
  });

  async function submit(command?: 'CANCEL' | 'RESUME') {
    if (!room || sending.current || error) return;
    const query = draft.trim();
    if (command ? !room.workId || !goal?.requestRevision : !canStart || room.workId) return;
    if (command !== 'CANCEL' && (!command || needsInput) && !query) return;
    sending.current = true;
    setBusy(true);
    setNotice('');
    try {
      const result = await engage<Work>(
        command ? status + '/control' : base + '/messages',
        { ...headers, 'Idempotency-Key': crypto.randomUUID() },
        command
          ? {
              command,
              requestRevision: goal?.requestRevision,
              ...(command === 'RESUME' && needsInput ? { directive: { query } } : {}),
            }
          : { query }
      );
      if (!mounted.current) return;
      if (!command) setQuestion(query);
      setDraft('');
      receive(result);
    } catch {
      setError('Could not confirm the request. Refresh to check its status before sending again.');
    } finally {
      sending.current = false;
      setBusy(false);
    }
  }

  if (!canStart && !active && !room?.workId)
    return <Alert severity="info">New messages are unavailable. Check repository access.</Alert>;

  return (
    <Stack ref={latest} spacing={2}>
      {question && (
        <Typography
          sx={{
            alignSelf: 'flex-end',
            bgcolor: 'action.hover',
            p: 2,
            borderRadius: '8px',
            whiteSpace: 'pre-wrap',
            overflowWrap: 'anywhere',
          }}
        >
          {question}
        </Typography>
      )}
      {error ? (
        <Alert severity="warning">{error}</Alert>
      ) : notice ? (
        <Alert severity="info">{notice}</Alert>
      ) : (
        room?.workId && (
          <Stack spacing={1} role="status">
            {needsInput && goal?.questions?.length ? (
              Array.from(new Set(goal.questions)).map(q => (
                <Typography key={q} sx={{ overflowWrap: 'anywhere' }}>
                  {q}
                </Typography>
              ))
            ) : (
              <Typography color="text.secondary">
                {paused
                  ? 'Conversation paused.'
                  : work?.reviewStopped
                    ? 'The repository review stopped. Waiting for the chat to close.'
                    : goal?.assignments?.some(a => a.execution === 'EXTERNAL' && a.state === 'ACTIVE')
                      ? 'Reviewing the repository...'
                      : 'Working on your question...'}
              </Typography>
            )}
            {goal?.requestRevision && (
              <Stack direction="row" gap={1}>
                {paused && !needsInput && (
                  <Button disabled={busy} onClick={() => void submit('RESUME')}>
                    Resume
                  </Button>
                )}
                <Button
                  disabled={busy}
                  startIcon={<StopCircleOutlined />}
                  onClick={() => void submit('CANCEL')}
                >
                  Cancel request
                </Button>
              </Stack>
            )}
          </Stack>
        )
      )}
      {(!room?.workId || needsInput) && !error && (
        <Stack
          component="form"
          spacing={1}
          onSubmit={event => {
            event.preventDefault();
            void submit(needsInput ? 'RESUME' : undefined);
          }}
        >
          <Stack direction="row" spacing={1} alignItems="center">
            <TextField
              label={needsInput ? 'Your reply' : 'Ask ProdUS AI'}
              multiline
              fullWidth
              maxRows={6}
              value={draft}
              disabled={!canWrite}
              inputProps={{ maxLength: 8000 }}
              onChange={event => setDraft(event.target.value)}
              onKeyDown={event => {
                if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
                  event.preventDefault();
                  event.currentTarget.closest('form')?.requestSubmit();
                }
              }}
            />
            <Tooltip title="Send">
              <span>
                <IconButton
                  aria-label="Send"
                  color="primary"
                  type="submit"
                  disabled={!canWrite || !draft.trim()}
                >
                  <SendOutlined />
                </IconButton>
              </span>
            </Tooltip>
          </Stack>
          <Typography variant="caption" color="text.secondary">
            Read-only repository access. OpenAI and LoomAI may process code. Findings and citations
            are saved in ProdUS.
          </Typography>
        </Stack>
      )}
    </Stack>
  );
}
