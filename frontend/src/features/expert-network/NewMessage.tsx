'use client';
import { Alert, Button, Stack, TextField } from '@mui/material';
import { useState } from 'react';

import type { ConversationCreatePayload } from './types';
import { useNetworkMessageAction } from './useNetworkMessageAction';
export default function NewMessage({ target }: { target: ConversationCreatePayload }) {
  const [open, set] = useState(false);
  const [body, type] = useState('');
  const send = useNetworkMessageAction();
  if (!open)
    return (
      <Button variant="outlined" sx={{ alignSelf: 'start' }} onClick={() => set(true)}>
        Message
      </Button>
    );
  return (
    <Stack gap={1.5}>
      <TextField
        multiline
        minRows={2}
        label="Your message"
        value={body}
        onChange={e => type(e.target.value)}
      />
      {send.isError && (
        <Alert severity="warning">Message not sent. Check the recipient and try again.</Alert>
      )}
      <Stack direction="row" gap={1}>
        <Button
          variant="contained"
          disabled={!body.trim() || send.isPending}
          onClick={() => send.mutate({ ...target, initialMessage: body.trim() })}
        >
          Send message
        </Button>
        <Button disabled={send.isPending} onClick={() => set(false)}>
          Cancel
        </Button>
      </Stack>
    </Stack>
  );
}
