'use client';
import { Alert, Button, Stack, TextField, Typography } from '@mui/material';
import { IconMessage } from '@tabler/icons-react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

import useAuth from '@/hooks/useAuth';

import { getJson, postJson } from '../platform/api';
import type {
  ProjectWorkspace,
  ScannerEvidenceItem,
  ScannerRiskThread,
  WorkspaceChat,
} from '../platform/types';

import { displayName } from './networkPresentation';
import { Note, Row, State, Empty } from './NetworkUI';
export function WorkEvidence({
  w,
  risk,
  parent,
}: {
  w: ProjectWorkspace;
  risk: ScannerRiskThread | undefined;
  parent: string;
}) {
  const { user } = useAuth();
  const data = useQuery({
    queryKey: ['network', 'evidence', user?.id, w.id],
    retry: false,
    queryFn: () =>
      getJson<ScannerEvidenceItem[]>('/scanner/evidence?workspaceId=' + encodeURIComponent(w.id)),
  });
  const items = data.data?.filter(
    i =>
      i.workspaceId === w.id &&
      (!risk ||
        (!!risk.currentFindingId &&
          risk.currentFindingId === i.findingId &&
          risk.productProfileId === i.productProfileId))
  );
  return (
    <>
      {risk && <Note title={risk.title}>{risk.evidenceRequired || risk.description}</Note>}
      <State query={data} label="evidence">
        {items?.map(i =>
          i.redactionStatus === 'SENSITIVE_HIDDEN' ? (
            <Empty key={i.id}>Restricted evidence</Empty>
          ) : (
            <Note key={i.id} title={i.title}>
              {i.summary || i.source}
            </Note>
          )
        )}
        {!items?.length && <Empty>No linked evidence is available.</Empty>}
      </State>
      <Row title="Ask in workspace" icon={<IconMessage />} href={parent + '&mode=chat'} />
    </>
  );
}
export function WorkspaceDiscussion({
  workspace,
  topic,
}: {
  workspace: string;
  topic: string | undefined;
}) {
  const { user } = useAuth();
  const [body, set] = useState('');
  const client = useQueryClient();
  const path = '/workspaces/' + encodeURIComponent(workspace) + '/chat';
  const chat = useQuery({
    queryKey: ['network', 'discussion', user?.id, workspace],
    retry: false,
    queryFn: async () => {
      const data = await getJson<WorkspaceChat>(path);
      if (data.workspaceId !== workspace) throw Error('Invalid workspace');
      return data;
    },
  });
  const issue = chat.data?.mentionableFindings.find(f => f.id === topic);
  const send = useMutation({
    mutationFn: () =>
      postJson(path + '/messages', {
        body: body.trim(),
        mentionedRiskIds: issue ? [issue.id] : [],
      }),
    retry: false,
    onSuccess: async () => {
      set('');
      await chat.refetch();
      void client.invalidateQueries({ queryKey: ['network', 'conversations'] });
    },
  });
  return (
    <State query={chat} label="workspace discussion">
      {topic && !issue ? (
        <Alert severity="warning">This finding is no longer available for discussion.</Alert>
      ) : (
        <>
          {issue && <Note title="Linked finding">{issue.title}</Note>}
          <Stack spacing={2} maxHeight={380} overflow="auto">
            {chat.data?.messages.map(m => (
              <Note title={displayName(m.sender?.email)} key={m.id}>
                <Typography>{m.body}</Typography>
                {m.mentions.map(i => (
                  <Typography key={i.id} color="text.secondary">
                    {i.title}
                  </Typography>
                ))}
              </Note>
            ))}
            {!chat.data?.messages.length && <Empty>No messages yet.</Empty>}
          </Stack>
          <TextField
            multiline
            minRows={2}
            label="Message everyone in this workspace"
            value={body}
            onChange={e => set(e.target.value)}
          />
          {send.isError && <Alert severity="warning">Message not sent. Try again.</Alert>}
          <Button
            variant="contained"
            sx={{ alignSelf: 'flex-start' }}
            disabled={send.isPending || !body.trim()}
            onClick={() => send.mutate()}
          >
            Send message
          </Button>
        </>
      )}
    </State>
  );
}
