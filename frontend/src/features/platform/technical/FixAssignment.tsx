import { Alert, Button, MenuItem, Stack, TextField, Typography } from '@mui/material';
import { IconArrowRight } from '@tabler/icons-react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { postJson } from '../api';
import type { Entry, Journey, Option } from '../journey/journey';
import { citations, type Note } from './reviewNotes';

// A model can suggest a label, never a package or a destination ID.
export function suggestedService(note: Note, services: Option[]) {
  const topic = citations(note)[0]?.topic;
  const skill = note.saved?.skills?.find(item => item.area === topic);
  const key = (value: string) =>
    value
      .toLowerCase()
      .trim()
      .replace(/[\s_-]+/g, '-');
  for (const label of [note.source?.service, skill?.service]) {
    if (!label?.trim()) continue;
    const exact = services.filter(s => [s.slug, s.name].some(v => v && key(v) === key(label)));
    if (exact.length === 1) return exact[0];
  }
  const slug: Record<string, string> = {
    SQL_QUERIES: 'query-optimization',
    REQUEST_LATENCY: 'backend-optimization',
    FRONTEND_WEIGHT: 'frontend-optimization',
    DELIVERY_PIPELINE: 'ci-cd-setup',
    PERFORMANCE: 'performance-audit',
    CODE_SIZE: 'code-refactor',
  };
  const fallback = slug[topic?.replace(/^SK_LIB_/, '') ?? ''];
  return fallback ? services.find(s => s.slug === fallback) : undefined;
}

export default function FixAssignment({
  note,
  j,
  href,
  cancel,
}: {
  note: Note;
  j: Journey;
  href: string;
  cancel: () => void;
}) {
  const client = useQueryClient();
  const router = useRouter();
  const { services, workspaces, modules = [] } = j.choices!;
  const source = note.source!;
  const recommended = suggestedService(note, services);
  const [serviceId, setService] = useState(recommended?.id ?? '');
  const [workspaceId, setWorkspace] = useState(
    workspaces.length === 1 ? workspaces[0]!.id : workspaces.length ? '' : 'new'
  );
  const [name, setName] = useState('');
  const [title, setTitle] = useState(source.recommendation);
  const [proof, setProof] = useState(source.verify);
  const [command] = useState(() => crypto.randomUUID());
  const chosen = services.find(s => s.id === serviceId);
  const workspace = workspaces.find(w => w.id === workspaceId);
  const create = workspaceId === 'new';
  const existing = modules.find(m => m.workspace === workspaceId && m.service === serviceId);
  const { review, step, index } = note.record;
  const assignment = useMutation({
    retry: false,
    mutationFn: () =>
      postJson<Entry, object>('/journeys/products/' + j.product + '/fix', {
        kind: 'assign-fix',
        version: j.version,
        command,
        data: {
          finding: note.note
            ? { note: note.note.version }
            : { review, step, index, text: source.title + ' ' + source.impact },
          service: serviceId,
          serviceStamp: chosen?.stamp,
          title: title.trim(),
          proof: proof.trim(),
          ...(create
            ? { newWorkspace: name.trim() }
            : {
                workspace: workspaceId,
                workspaceStamp: workspace?.stamp,
                module: existing?.module ?? null,
              }),
        },
      }),
    onSuccess: async result => {
      await Promise.all(
        ['journey', 'workspaces', 'products'].map(key =>
          client.invalidateQueries({ queryKey: [key] })
        )
      );
      router.replace(
        href.replace(
          /([?&]note=)[^&]*/,
          (_, prefix) => prefix + encodeURIComponent(String(result.data.findingIdentity))
        )
      );
    },
  });
  const ready =
    chosen?.stamp && (create ? name.trim() : workspace?.stamp) && title.trim() && proof.trim();
  const busy = assignment.isPending || assignment.isSuccess;
  return (
    <Stack
      spacing={2}
      component="form"
      onSubmit={e => {
        e.preventDefault();
        if (ready && !busy && !assignment.isError) assignment.mutate();
      }}
    >
      <TextField
        select
        label="Service"
        value={serviceId}
        onChange={e => setService(e.target.value)}
        helperText={recommended && 'Suggested: ' + recommended.name}
        disabled={busy}
      >
        {services.map(s => (
          <MenuItem key={s.id} value={s.id}>
            {s.name}
          </MenuItem>
        ))}
      </TextField>
      <TextField
        select
        label="Workspace"
        value={workspaceId}
        disabled={busy}
        onChange={e => setWorkspace(e.target.value)}
      >
        {workspaces.map(w => (
          <MenuItem key={w.id} value={w.id}>
            {w.name}
          </MenuItem>
        ))}
        <MenuItem value="new">Create a workspace</MenuItem>
      </TextField>
      {create && (
        <TextField
          label="Workspace name"
          value={name}
          disabled={busy}
          onChange={e => setName(e.target.value)}
          inputProps={{ maxLength: 120 }}
        />
      )}
      <TextField
        label="Fix"
        value={title}
        multiline
        disabled={busy}
        inputProps={{ maxLength: 250 }}
        onChange={e => setTitle(e.target.value)}
      />
      <TextField
        label="How to verify"
        value={proof}
        multiline
        disabled={busy}
        inputProps={{ maxLength: 500 }}
        onChange={e => setProof(e.target.value)}
      />
      {!!ready && (
        <Typography variant="body2" color="text.secondary">
          {create && 'Create ' + name.trim() + '. '}
          {existing
            ? 'Assign this fix to the existing service.'
            : 'Add this service and create one milestone for the fix.'}
          {!j.id && ' Start a technical plan for this commit.'}
        </Typography>
      )}
      {assignment.isError ? (
        <Alert
          severity="warning"
          action={<Button onClick={() => window.location.reload()}>Reload</Button>}
        >
          Assignment not confirmed. Check the latest workspace before trying again.
        </Alert>
      ) : (
        <Button
          type="submit"
          variant="contained"
          disabled={!ready || busy}
          endIcon={<IconArrowRight size={18} />}
        >
          {busy ? 'Assigning…' : 'Assign to workspace'}
        </Button>
      )}
      <Button disabled={busy} onClick={cancel}>
        Cancel
      </Button>
    </Stack>
  );
}
