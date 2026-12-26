import {
  Alert,
  Box,
  Button,
  ButtonBase,
  Chip,
  Divider,
  IconButton,
  Stack,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import {
  IconArrowLeft,
  IconCheck,
  IconCloudUpload,
  IconDownload,
  IconFileText,
  IconPlayerPause,
  IconPlayerPlay,
  IconPlus,
  IconRefresh,
  IconUpload,
} from '@tabler/icons-react';
import { useRef, useState } from 'react';

import { errorMessageFromUnknown } from '../platformTheme';
import type { SkillCard } from '../review/reviewModel';

import { Confirm } from './States';

export type Edit = { markdown: string; area?: string; token?: string };
export type Check = { card: SkillCard; prompt?: string };
type Entry = {
  card: SkillCard;
  markdown: string;
  published?: SkillCard;
  token: string;
  editedAt: string;
};
export type Library = { enabled: boolean; workerReady: boolean; entries: Entry[] };
type Action = 'draft' | 'publish' | 'validate' | 'test' | 'disable';
type Props = {
  library: Library;
  submit: (action: Action, edit: Edit) => Promise<Library | Check>;
  reload: () => Promise<void>;
};

const example = `---
id: CACHE_POLICY
name: Cache efficiency
category: Performance
description: Find repeated reads that could safely reuse results.
service: Application performance
---
## Objective
Reduce avoidable work on frequently visited screens.

## Instructions
Trace a read through its callers. Identify repeated loads for the same inputs.
Account for freshness, invalidation and user boundaries. Do not claim measured savings.

## Findings
Cite the file and line, describe impact, suggest a specific change and explain how to verify it.
`;

export function SkillStudio({ library, submit, reload }: Props) {
  const input = useRef<HTMLInputElement>(null);
  const [editing, setEditing] = useState(false);
  const [entry, select] = useState<Entry>();
  const [markdown, setText] = useState('');
  const [check, setCheck] = useState<Check>();
  const [confirm, setConfirm] = useState<'disable' | 'publish'>();
  const [query, filter] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, fail] = useState('');
  const [notice, notify] = useState('');
  const dirty = editing && markdown !== (entry?.markdown ?? example);
  const leave = () => !dirty || window.confirm('Discard unsaved changes?');
  const reset = (value: string) => {
    setText(value);
    setCheck(undefined);
    notify('');
    fail('');
  };
  const open = (selected?: Entry, contents?: string) => {
    if (!leave()) return;
    select(selected);
    setEditing(true);
    reset(contents ?? selected?.markdown ?? example);
  };
  const run = async (action: Action) => {
    if (busy) return;
    setBusy(true);
    setConfirm(undefined);
    fail('');
    notify('');
    try {
      const result = await submit(action, {
        markdown,
        ...(entry && { token: entry.token, area: entry.card.area }),
      });
      if ('entries' in result) {
        setEditing(false);
        filter('');
        notify(
          action === 'publish'
            ? 'Published'
            : action === 'disable'
              ? 'Skill disabled'
              : 'Draft saved'
        );
      } else {
        setCheck(result);
      }
    } catch (e) {
      setCheck(undefined);
      fail(
        errorMessageFromUnknown(
          e,
          'Unable to complete that action. Check the file or reload the library.'
        )
      );
    } finally {
      setBusy(false);
    }
  };
  const imported = async (file?: File) => {
    if (!file) return;
    if (file.name !== 'SKILL.md' || file.size > 8192) {
      fail('Choose a SKILL.md file of 8 KB or less.');
      return;
    }
    setBusy(true);
    try {
      const body = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer());
      if (!editing) open(undefined, body);
      else if (leave()) reset(body);
    } catch {
      fail('The file could not be read as UTF-8.');
    } finally {
      setBusy(false);
    }
  };
  const visible = library.entries.filter(({ card }) =>
    [card.name, card.area, card.category, card.service]
      .join(' ')
      .toLowerCase()
      .includes(query.trim().toLowerCase())
  );
  const working = check?.card;
  const upload = (
    <Button
      disabled={busy}
      variant="outlined"
      startIcon={<IconUpload size={18} />}
      onClick={() => input.current?.click()}
    >
      Import SKILL.md
    </Button>
  );
  const refresh = (
    <Tooltip title="Reload library">
      <span>
        <IconButton
          disabled={busy}
          aria-label="Reload library"
          onClick={() => {
            if (leave()) void reload();
          }}
        >
          <IconRefresh size={20} />
        </IconButton>
      </span>
    </Tooltip>
  );

  return (
    <Stack spacing={2} sx={{ overflowWrap: 'anywhere' }}>
      <input
        hidden
        ref={input}
        type="file"
        accept=".md,text/markdown"
        onChange={event => {
          void imported(event.target.files?.[0]);
          event.target.value = '';
        }}
      />
      {(!library.enabled || !library.workerReady) && (
        <Alert severity="warning">
          {library.enabled
            ? 'Waiting for a compatible repository worker.'
            : 'Studio reviews are not enabled on this server.'}{' '}
          Published skills will be available when both services are ready.
        </Alert>
      )}
      {notice && (
        <Alert severity="success" onClose={() => notify('')}>
          {notice}
        </Alert>
      )}
      {error && (
        <Alert severity="error" role="alert">
          {error}
        </Alert>
      )}
      {!editing ? (
        <>
          <Stack direction="row" flexWrap="wrap" alignItems="center" gap={1}>
            <TextField
              size="small"
              label="Find a skill"
              type="search"
              value={query}
              onChange={e => filter(e.target.value)}
              sx={{ flex: '1 1 220px' }}
            />
            {refresh}
            {upload}
            <Button
              variant="contained"
              disabled={busy}
              startIcon={<IconPlus size={18} />}
              onClick={() => open()}
            >
              New skill
            </Button>
          </Stack>
          <Box component="section" aria-label="Skill library">
            <Typography variant="h4" sx={{ mb: 1 }}>
              Review library
            </Typography>
            <Divider />
            {visible.map(item => {
              const live = item.published;
              const changes = live && live.digest !== item.card.digest;
              return (
                <ButtonBase
                  key={item.card.area}
                  disabled={busy}
                  onClick={() => open(item)}
                  sx={{
                    width: '100%',
                    py: 2,
                    px: 1,
                    gap: 1.5,
                    textAlign: 'left',
                    justifyContent: 'flex-start',
                    borderBottom: 1,
                    borderColor: 'divider',
                    '&:hover, &:focus-visible': { bgcolor: 'action.hover' },
                  }}
                >
                  <IconFileText size={22} style={{ flexShrink: 0 }} />
                  <Box sx={{ flex: 1, minWidth: 0 }}>
                    <Typography component="span" display="block" fontWeight={650}>
                      {item.card.name}
                    </Typography>
                    <Typography component="span" variant="body2" color="text.secondary">
                      {item.card.category} · {new Date(item.editedAt).toLocaleDateString()}
                    </Typography>
                  </Box>
                  <Chip
                    size="small"
                    color={live ? 'success' : 'default'}
                    label={changes ? 'Live + draft' : live ? 'Published' : 'Draft'}
                  />
                </ButtonBase>
              );
            })}
            {!visible.length && (
              <Box sx={{ py: 5, textAlign: 'center' }}>
                <IconFileText size={32} />
                <Typography sx={{ mt: 1 }}>
                  {query ? 'No matching skills.' : 'No custom skills yet.'}
                </Typography>
              </Box>
            )}
          </Box>
        </>
      ) : (
        <>
          <Stack direction="row" alignItems="center" flexWrap="wrap" gap={1}>
            <Button
              disabled={busy}
              startIcon={<IconArrowLeft size={18} />}
              onClick={() => {
                if (leave()) {
                  setEditing(false);
                  reset('');
                }
              }}
            >
              Library
            </Button>
            <Typography variant="h4" component="h2" sx={{ flex: '1 1 160px' }}>
              {entry?.card.name ?? 'New skill'}
            </Typography>
            {refresh}
            {upload}
            <Tooltip title="Download SKILL.md">
              <IconButton
                aria-label="Download SKILL.md"
                component="a"
                download="SKILL.md"
                href={'data:text/markdown;charset=utf-8,' + encodeURIComponent(markdown)}
              >
                <IconDownload size={20} />
              </IconButton>
            </Tooltip>
          </Stack>
          <Box
            sx={{
              display: 'grid',
              gridTemplateColumns: { xs: 'minmax(0,1fr)', md: 'minmax(0,1.6fr) minmax(260px,1fr)' },
              gap: 2.5,
            }}
          >
            <Stack spacing={1.5}>
              <TextField
                multiline
                label="SKILL.md"
                value={markdown}
                disabled={busy}
                fullWidth
                minRows={14}
                maxRows={22}
                onChange={e => reset(e.target.value)}
                slotProps={{ htmlInput: { spellCheck: false, maxLength: 16384 } }}
                sx={{
                  '& textarea': {
                    fontFamily: 'ui-monospace, Menlo, monospace',
                    fontSize: 13,
                    lineHeight: 1.65,
                  },
                }}
              />
              <Stack direction="row" flexWrap="wrap" gap={1}>
                <Button
                  disabled={busy || !markdown.trim()}
                  variant="contained"
                  startIcon={<IconCheck size={18} />}
                  onClick={() => run('validate')}
                >
                  Validate
                </Button>
                <Button
                  disabled={busy || !markdown.trim()}
                  variant="outlined"
                  onClick={() => run('draft')}
                >
                  Save draft
                </Button>
                {entry?.published && (
                  <Button
                    disabled={busy || dirty}
                    color="error"
                    startIcon={<IconPlayerPause size={18} />}
                    onClick={() => setConfirm('disable')}
                  >
                    Disable
                  </Button>
                )}
              </Stack>
            </Stack>
            <Stack spacing={1.5} aria-live="polite">
              <Typography variant="h4" component="h3">
                Owner preview
              </Typography>
              {!working ? (
                <Typography color="text.secondary">Awaiting validation</Typography>
              ) : (
                <>
                  <Box sx={{ borderLeft: 3, borderColor: 'success.main', pl: 2, py: 0.5 }}>
                    <Typography color="success.main" variant="body2" fontWeight={650}>
                      {working.category}
                    </Typography>
                    <Typography variant="h3" component="h4" my={1}>
                      {working.name}
                    </Typography>
                    <Typography>{working.description}</Typography>
                    <Typography variant="body2" color="text.secondary" mt={1.5}>
                      {working.service}
                    </Typography>
                  </Box>
                  <Divider />
                  <Typography variant="body2">Read-only · One review turn</Typography>
                  <Button
                    variant="outlined"
                    disabled={busy}
                    startIcon={<IconPlayerPlay size={17} />}
                    onClick={() => run('test')}
                  >
                    Test preview
                  </Button>
                  {check?.prompt && (
                    <>
                      <Alert severity="success">Prompt assembled locally. No model call.</Alert>
                      <Box component="details">
                        <summary>Worker prompt</summary>
                        <Box
                          component="pre"
                          sx={{
                            whiteSpace: 'pre-wrap',
                            maxHeight: 240,
                            overflow: 'auto',
                            fontSize: 12,
                          }}
                        >
                          {check.prompt}
                        </Box>
                      </Box>
                    </>
                  )}
                  <Button
                    variant="contained"
                    disabled={busy || working.digest === entry?.published?.digest}
                    startIcon={<IconCloudUpload size={18} />}
                    onClick={() => setConfirm('publish')}
                  >
                    Publish
                  </Button>
                </>
              )}
            </Stack>
          </Box>
        </>
      )}
      {confirm && (
        <Confirm
          pending={busy}
          title={confirm === 'publish' ? 'Publish ' + working?.name + '?' : 'Disable this skill?'}
          action={confirm === 'publish' ? 'Publish' : 'Disable'}
          onAccept={() => run(confirm)}
          onClose={() => setConfirm(undefined)}
        >
          {confirm === 'publish'
            ? 'New approvals will use this file.'
            : 'Owners will no longer be able to select this skill.'}{' '}
          Approved reviews and saved reports will not change.
        </Confirm>
      )}
    </Stack>
  );
}
