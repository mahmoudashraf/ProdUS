'use client';

import { Alert, Box, Button, MenuItem, Stack, TextField, Typography } from '@mui/material';
import { useQueryClient } from '@tanstack/react-query';
import { IconFileUpload, IconShieldCheck } from '@tabler/icons-react';
import { useRef, useState } from 'react';
import { postJson } from '../api';
import { externalImportProviders } from '../ownerProductizationWorkspaceConfig';
import { Next, ReviewPage, Split } from './ReviewLayout';
import { reviewsFor } from './reviews';

const providers = externalImportProviders.filter(p =>
  ['GENERIC_JSON', 'SARIF', 'GITHUB_DEPENDABOT', 'GITHUB_CODE_SCANNING'].includes(p.value)
);
const maxBytes = 2_000_000;
type Receipt = {
  productId: string;
  count: number;
  sample: string[];
  runId?: string;
  existing: boolean;
};

export default function OwnerReportImport({ product }: { product: { id: string; name: string } }) {
  const links = reviewsFor(product.id);
  const client = useQueryClient();
  const [provider, setProvider] = useState('SARIF');
  const [payload, setPayload] = useState('');
  const [filename, setFilename] = useState('');
  const [receipt, setReceipt] = useState<Receipt>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const input = useRef<HTMLInputElement>(null);

  function clearPreview() {
    setReceipt(undefined);
    setError('');
  }

  async function read(file: File) {
    clearPreview();
    setPayload('');
    setFilename('');
    if (file.size > maxBytes) return setError('The file exceeds 2 MB.');
    setBusy(true);
    try {
      const raw = await file.text();
      if (!raw.trim()) return setError('The selected file is empty.');
      setFilename(file.name);
      if (/\.sarif(\.json)?$/i.test(file.name) || /"runs"\s*:/.test(raw.slice(0, 1000)))
        setProvider('SARIF');
      else if (provider === 'SARIF') setProvider('GENERIC_JSON');
      setPayload(raw);
    } catch {
      setError('Could not read this file. Choose another report.');
    } finally {
      setBusy(false);
    }
  }

  async function submit() {
    if (busy || !payload.trim() || receipt?.runId) return;
    setError('');
    if (new Blob([payload]).size > maxBytes) return setError('The report exceeds 2 MB.');
    setBusy(true);
    const confirm = !!receipt;
    try {
      const result = await postJson<Receipt, object>('/scanner/imports/report', {
        productId: product.id,
        provider,
        artifactPayload: payload,
        confirm,
      });
      if (
        result.productId !== product.id ||
        !(result.count > 0) ||
        !Array.isArray(result.sample) ||
        (confirm && !result.runId) ||
        !!result.runId !== (confirm || result.existing)
      )
        throw Error('Unexpected receipt');
      setReceipt(result);
      if (result.runId) {
        setPayload('');
        for (const key of [
          'scanner-current-risks',
          'scanner-summary',
          'review-options',
          'productization-engine',
        ])
          void client.invalidateQueries({ queryKey: [key, product.id] });
      }
    } catch (e) {
      const status = (e as { response?: { status?: number } })?.response?.status;
      setError(
        status === 400
          ? 'Check the format and include 1 to 250 distinct findings. GitHub exports must contain open alerts only.'
          : status === 413
            ? 'The report exceeds the upload limit.'
            : status === 403
              ? 'Only the product owner can import this report.'
              : confirm
                ? 'Save not confirmed. Check review history before trying again.'
                : 'Could not preview this report. Nothing was saved.'
      );
    } finally {
      setBusy(false);
    }
  }
  const saved = !!receipt?.runId;
  return (
    <ReviewPage
      parent={links.list('Security')}
      back="Security findings"
      title="Import report"
      sub={product.name}
    >
      <Split
        aside={
          <>
            <IconShieldCheck size={24} />
            <Typography component="h2" variant="h4">
              What gets saved
            </Typography>
            <Typography>
              Only the findings are saved to this product. The original file stays with you.
            </Typography>
            <Typography color="text.secondary" variant="body2">
              Remove credentials and private data before previewing. Importing does not run a scan,
              start an AI review or close existing findings.
            </Typography>
            <Next href={links.history}>Review history</Next>
          </>
        }
      >
        {!receipt && (
          <>
            <TextField
              select
              label="Report format"
              size="small"
              value={provider}
              disabled={busy}
              helperText={
                provider.startsWith('GITHUB_')
                  ? 'Open alerts only · Up to 250 distinct findings'
                  : '1 to 250 distinct findings'
              }
              onChange={e => {
                setProvider(e.target.value);
                clearPreview();
              }}
            >
              {providers.map(p => (
                <MenuItem key={p.value} value={p.value}>
                  {p.label}
                </MenuItem>
              ))}
            </TextField>
            <Box
              sx={{
                border: '1px dashed',
                borderColor: 'divider',
                py: 3,
                px: 2,
                textAlign: 'center',
              }}
            >
              <input
                type="file"
                hidden
                ref={input}
                aria-label="Report file"
                accept=".sarif,.json,application/json"
                onChange={e => {
                  const file = e.target.files?.[0];
                  e.target.value = '';
                  if (file) void read(file);
                }}
              />
              <Button
                variant="outlined"
                startIcon={<IconFileUpload size={19} />}
                onClick={() => input.current?.click()}
                disabled={busy}
              >
                {filename ? 'Change file' : 'Choose file'}
              </Button>
              <Typography variant="body2" color="text.secondary" mt={1}>
                {filename || 'JSON or SARIF · Up to 2 MB'}
              </Typography>
            </Box>
            {filename ? (
              <Button
                onClick={() => {
                  setPayload('');
                  setFilename('');
                  clearPreview();
                }}
                disabled={busy}
              >
                Remove file
              </Button>
            ) : (
              <TextField
                label="Or paste report contents"
                multiline
                minRows={4}
                maxRows={7}
                disabled={busy}
                value={payload}
                onChange={e => {
                  setPayload(e.target.value);
                  clearPreview();
                }}
              />
            )}
          </>
        )}
        {receipt && (
          <Stack gap={1.5}>
            <Typography variant="h4" component="h2">
              {receipt.existing
                ? 'Report already saved'
                : saved
                  ? 'Report imported'
                  : 'Review before saving'}
            </Typography>
            <Typography>
              {receipt.count} {receipt.count === 1 ? 'finding' : 'findings'} · {product.name}
            </Typography>
            {receipt.sample.map((title, i) => (
              <Typography key={i} variant="body2">
                {title}
              </Typography>
            ))}
            {receipt.count > receipt.sample.length && (
              <Typography>+ {receipt.count - receipt.sample.length} more</Typography>
            )}
            {receipt.runId && <Next href={links.run(receipt.runId)}>Open report</Next>}
          </Stack>
        )}
        {error && <Alert severity="warning">{error}</Alert>}
        {!saved && (
          <Stack direction="row" flexWrap="wrap" gap={1}>
            <Button disabled={busy || !payload.trim()} variant="contained" onClick={submit}>
              {busy ? 'Please wait…' : receipt ? 'Save findings' : 'Preview findings'}
            </Button>
            {receipt && (
              <Button disabled={busy} onClick={clearPreview}>
                Back to report
              </Button>
            )}
          </Stack>
        )}
      </Split>
    </ReviewPage>
  );
}
