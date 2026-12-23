import {
  Alert,
  Button,
  Checkbox,
  FormControlLabel,
  LinearProgress,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import { IconMessage } from '@tabler/icons-react';
import { useQuery, useMutation } from '@tanstack/react-query';
import Link from 'next/link';
import { useState } from 'react';

import { getJson, postJson } from '../api';
import { formatLabel } from '../PlatformComponents';
import { ReviewPage, Row, Split } from '../technical/ReviewLayout';
import { when } from '../technical/reviews';
import type { WorkspaceChat } from '../types';

import { ErrorNotice } from './Controls';
import { person } from './model';
import type { Props } from './useDelivery';

export default function Discussion({ w }: Props) {
  const { links: l, workspace, params } = w;
  const decisions = params.get('mode') === 'decisions';
  const topic = params.get('topic');
  const path = w.path + '/chat';
  const queryKey = ['workspaces', workspace.id, 'chat'];
  const query = useQuery({
    queryKey,
    enabled: !decisions,
    retry: false,
    queryFn: async () => {
      const chat = await getJson<WorkspaceChat>(path);
      if (chat?.workspaceId !== workspace.id || !Array.isArray(chat.messages))
        throw Error('Discussion unavailable');
      return chat;
    },
  });
  const [body, type] = useState('');
  const [notesOnly, showNotes] = useState(false);
  const [picked, set] = useState<string[]>([]);
  const [search, filter] = useState('');
  const chat = query.data;
  const mentionable = chat?.mentionableFindings || [];
  const issue = mentionable.find(r => r.id === topic);
  const ids = mentionable.filter(r => r.id === topic || picked.includes(r.id)).map(r => r.id);
  const send = useMutation({
    retry: false,
    mutationFn: () =>
      postJson<WorkspaceChat, object>(path + '/messages', {
        body: body.trim(),
        mentionedRiskIds: ids,
      }),
    onSuccess: async () => {
      type('');
      set([]);
      await query.refetch();
    },
  });
  const messages = chat?.messages.filter(m => !topic || m.mentions.some(t => t.id === topic)) || [];
  const notes = messages.filter(m =>
    /\b(decision|decided|approve|approved|accept|accepted|block|blocked|owner|handoff|ship)\b/i.test(
      m.body
    )
  );
  const shown = notesOnly ? notes : messages;
  const mentioned = Array.from(
    new Set(messages.flatMap(m => m.mentions.map(t => t.serviceName).filter(Boolean)))
  );
  if (decisions) {
    const records = w.summary.governanceCriteria
      .flatMap(c => c.reviews.map(review => ({ c, review })))
      .sort((a, b) => (b.review.createdAt || '').localeCompare(a.review.createdAt || ''));
    return (
      <ReviewPage title="Decisions" parent={l.home} back={workspace.name}>
        {records.map(({ c, review }) => (
          <Row
            key={review.id}
            icon={<IconMessage />}
            title={
              formatLabel(review.decision) +
              ' · ' +
              (w.data.milestoneList.find(m => m.id === c.milestoneId)?.title || c.title)
            }
            href={l.accept(c.milestoneId) + '&criterion=' + c.id}
            hint={[review.reviewerEmail, when(review.createdAt), c.title, review.note]
              .filter(Boolean)
              .join(' · ')}
          />
        ))}
        {!records.length && !w.unavailable('acceptance criteria') && (
          <Typography>No delivery decisions recorded yet.</Typography>
        )}
        <Button component={Link} href={l.chat}>
          Workspace discussion
        </Button>
      </ReviewPage>
    );
  }
  return (
    <ReviewPage
      parent={topic ? l.finding(topic) : l.home}
      back={topic ? 'Finding' : workspace.name}
      title={issue?.title || 'Discussion'}
      {...(topic ? { sub: 'Finding discussion · ' + workspace.name } : {})}
    >
      {query.isLoading ? (
        <LinearProgress />
      ) : query.isError || !chat ? (
        <Alert
          severity="warning"
          action={<Button onClick={() => void query.refetch()}>Retry</Button>}
        >
          Discussion unavailable.
        </Alert>
      ) : (
        <Split
          aside={
            <>
              {topic && (
                <Button component={Link} href={l.chat}>
                  All messages
                </Button>
              )}
              <Row
                href={l.decisions}
                icon={<IconMessage />}
                title="Recorded decisions"
                hint="Delivery approvals and requests for changes"
              />
              {!!mentioned.length && (
                <Typography>Services mentioned: {mentioned.join(' · ')}</Typography>
              )}
              <Typography variant="h4">Participants</Typography>
              {chat.participants.map(p => (
                <Typography key={p.user.id}>
                  {person(p.user)} · {formatLabel(p.role)}
                </Typography>
              ))}
            </>
          }
        >
          {!!notes.length && (
            <FormControlLabel
              control={<Checkbox checked={notesOnly} onChange={(_, v) => showNotes(v)} />}
              label="Only messages mentioning decisions or blockers"
            />
          )}
          {shown.length ? (
            <Stack gap={2} maxHeight={370} overflow="auto" tabIndex={0} aria-label="Messages">
              {[...shown]
                .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''))
                .map(m => (
                  <Stack key={m.id} gap={0.75} borderBottom={1} borderColor="divider" pb={1}>
                    <Typography variant="body2" color="text.secondary">
                      {m.sender?.email || 'Workspace'} · {when(m.createdAt)}
                    </Typography>
                    <Typography whiteSpace="pre-wrap">{m.body}</Typography>
                    {m.mentions.map(t => (
                      <Button
                        key={t.id}
                        sx={{ textAlign: 'left', alignSelf: 'flex-start' }}
                        component={Link}
                        href={l.finding(t.id)}
                      >
                        {t.title} · {t.serviceName || formatLabel(t.currentState)}
                      </Button>
                    ))}
                  </Stack>
                ))}
            </Stack>
          ) : (
            <Typography>No messages yet.</Typography>
          )}
          {topic && !issue ? (
            <Alert severity="info">This finding can no longer be mentioned.</Alert>
          ) : (
            workspace.status !== 'CLOSED' && (
              <>
                <TextField
                  label="Message"
                  multiline
                  minRows={2}
                  value={body}
                  disabled={send.isPending}
                  onChange={e => type(e.target.value)}
                />
                {issue ? (
                  <Typography>Linked to {issue.title}</Typography>
                ) : (
                  !!mentionable.length && (
                    <details>
                      <summary>Link findings ({ids.length})</summary>
                      <Stack>
                        <TextField
                          label="Search findings"
                          value={search}
                          onChange={e => filter(e.target.value)}
                        />
                        {mentionable
                          .filter(t => t.title.toLowerCase().includes(search.toLowerCase()))
                          .map(t => (
                            <FormControlLabel
                              key={t.id}
                              label={[t.title, t.severity, t.sourceTool, t.serviceName]
                                .filter(Boolean)
                                .join(' · ')}
                              control={
                                <Checkbox
                                  checked={ids.includes(t.id)}
                                  onChange={(_, on) =>
                                    set(on ? [...picked, t.id] : picked.filter(v => v !== t.id))
                                  }
                                />
                              }
                            />
                          ))}
                      </Stack>
                    </details>
                  )
                )}
                <ErrorNotice error={send.error} />
                <Button
                  sx={{ alignSelf: 'flex-start' }}
                  variant="contained"
                  disabled={!body.trim() || send.isPending}
                  onClick={() => send.mutate()}
                >
                  Send message
                </Button>
              </>
            )
          )}
        </Split>
      )}
    </ReviewPage>
  );
}
