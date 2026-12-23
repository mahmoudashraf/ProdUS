'use client';
import {
  Alert,
  Box,
  Button,
  Checkbox,
  FormControlLabel,
  MenuItem,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import { useState } from 'react';
import Link from 'next/link';
import { Split, Focus, Next } from './technical/ReviewLayout';
import { reviewsFor } from './technical/reviews';
import type { ScannerProofRunPanelProps } from './scannerProofOperationsTypes';
import type { ScanRun } from './types';
import { purpose } from './technical/purposes';
export default function ScannerProofRunPanel({
  selectedProduct,
  scannerSources,
  scanToolOptions,
  activeScanRun,
  hostedScanBlockedReason,
  fullHostedScanBlockedReason,
  hostedScanForm,
  setHostedScanForm,
  isStartingHostedScan,
  isStartingFullHostedScan,
  isCancelingScan,
  onStartHostedScan,
  onStartFullHostedScan,
  onCancelScan,
  defaultToolsForDepth,
}: ScannerProofRunPanelProps) {
  const [full, setFull] = useState(false);
  const form = hostedScanForm;
  const links = reviewsFor(selectedProduct?.id || '');
  const checks = scanToolOptions.filter(tool => full || tool.depths.includes(form.depth));
  const source = scannerSources.find(s => s.id === form.sourceId);
  const reason = full ? fullHostedScanBlockedReason : hostedScanBlockedReason;
  const busy = isStartingHostedScan || isStartingFullHostedScan;
  const runtime = full || form.depth === 'RUNTIME_BASELINE';
  const image = full || form.depth === 'DEPENDENCY_CONTAINER';
  const target =
    form.runtimeTargetUrl ||
    (source?.providerType === 'RUNTIME_URL' ? source.externalReference : '') ||
    selectedProduct?.productUrl ||
    '';
  const change = (patch: Partial<typeof form>) =>
    setHostedScanForm(current => ({
      ...current,
      ...patch,
      authorizationConfirmed: false,
      runtimeAuthorizationConfirmed: false,
    }));
  const toggle = (key: string) =>
    change({
      toolKeys: form.toolKeys.includes(key)
        ? form.toolKeys.filter(k => k !== key)
        : [...form.toolKeys, key],
    });
  const submit = () => {
    if (!activeScanRun && !busy && !reason) (full ? onStartFullHostedScan : onStartHostedScan)();
  };
  if (activeScanRun)
    return (
      <Focus kicker="Review in progress" title="A check is already running">
        <Next href={links.run(activeScanRun.id)}>Follow progress</Next>
        <Button
          color="error"
          disabled={isCancelingScan || activeScanRun.cancelRequested}
          onClick={() => onCancelScan(activeScanRun.id)}
        >
          Cancel review
        </Button>
      </Focus>
    );
  return (
    <Box
      component="form"
      onSubmit={event => {
        event.preventDefault();
        submit();
      }}
    >
      <Split
        aside={
          <>
            <Focus
              kicker="Before you start"
              title={
                full
                  ? 'Full review'
                  : form.toolKeys.length +
                    (form.toolKeys.length === 1 ? ' check' : ' checks') +
                    ' selected'
              }
            >
              <Typography>
                {[
                  source?.displayName ||
                    (!runtime || full ? selectedProduct?.repositoryUrl : undefined) ||
                    selectedProduct?.name,
                  (full || form.depth === 'SAFE_STATIC') && form.branchRef,
                  runtime && target,
                  image && form.containerImageRef,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </Typography>
              <TextField
                label="Reason"
                size="small"
                value={form.reason}
                onChange={e => setHostedScanForm(c => ({ ...c, reason: e.target.value }))}
              />
              <FormControlLabel
                control={
                  <Checkbox
                    checked={form.authorizationConfirmed}
                    onChange={e =>
                      setHostedScanForm(c => ({ ...c, authorizationConfirmed: e.target.checked }))
                    }
                  />
                }
                label="I’m authorized to run these checks."
              />
              {runtime && (
                <FormControlLabel
                  control={
                    <Checkbox
                      checked={form.runtimeAuthorizationConfirmed}
                      onChange={e =>
                        setHostedScanForm(c => ({
                          ...c,
                          runtimeAuthorizationConfirmed: e.target.checked,
                        }))
                      }
                    />
                  }
                  label="I have permission to check this website."
                />
              )}
              {reason && !reason.startsWith('Confirm') && <Alert severity="info">{reason}</Alert>}
              <Button
                variant="contained"
                type="submit"
                sx={{ minHeight: 44 }}
                disabled={!!reason || busy}
              >
                {busy ? 'Starting...' : full ? 'Start full review' : 'Start review'}
              </Button>
            </Focus>
            <Button component={Link} href={links.settings + '&setup=source'}>
              Connect another source
            </Button>
          </>
        }
      >
        <TextField
          select
          label="What do you want to check?"
          value={full ? 'FULL' : form.depth}
          onChange={e => {
            const all = e.target.value === 'FULL';
            setFull(all);
            const depth = all ? 'SAFE_STATIC' : (e.target.value as ScanRun['depth']);
            const preferred = scannerSources.find(
              s =>
                s.authorizationStatus === 'AUTHORIZED' &&
                (depth === 'SAFE_STATIC'
                  ? ['GITHUB', 'GITLAB'].includes(s.providerType)
                  : depth === 'RUNTIME_BASELINE'
                    ? s.providerType === 'RUNTIME_URL'
                    : s.providerType === 'EXTERNAL_TOOL')
            );
            change({
              sourceId: preferred?.id || '',
              depth,
              toolKeys: defaultToolsForDepth(depth),
              branchRef: preferred?.defaultBranch || 'main',
              runtimeTargetUrl: '',
              containerImageRef: '',
            });
          }}
        >
          <MenuItem value="SAFE_STATIC">Repository</MenuItem>
          <MenuItem value="RUNTIME_BASELINE">Website</MenuItem>
          <MenuItem value="DEPENDENCY_CONTAINER">Dependencies & container</MenuItem>
          <MenuItem value="FULL">All three</MenuItem>
        </TextField>
        <TextField
          select
          label="Source"
          size="small"
          value={form.sourceId}
          SelectProps={{ displayEmpty: true }}
          InputLabelProps={{ shrink: true }}
          onChange={e =>
            change({
              sourceId: e.target.value,
              branchRef: scannerSources.find(s => s.id === e.target.value)?.defaultBranch || 'main',
              runtimeTargetUrl: '',
              containerImageRef: '',
            })
          }
        >
          <MenuItem value="">Product defaults</MenuItem>
          {scannerSources
            .filter(
              s =>
                s.id === form.sourceId ||
                (form.depth === 'SAFE_STATIC'
                  ? ['GITHUB', 'GITLAB'].includes(s.providerType)
                  : form.depth === 'RUNTIME_BASELINE'
                    ? s.providerType === 'RUNTIME_URL'
                    : s.providerType === 'EXTERNAL_TOOL')
            )
            .map(s => (
              <MenuItem disabled={s.authorizationStatus !== 'AUTHORIZED'} key={s.id} value={s.id}>
                {s.displayName}
                {s.authorizationStatus !== 'AUTHORIZED' ? ' (not authorized)' : ''}
              </MenuItem>
            ))}
        </TextField>
        {(full || form.depth === 'SAFE_STATIC') && (
          <TextField
            size="small"
            label="Branch"
            value={form.branchRef}
            onChange={e => change({ branchRef: e.target.value })}
          />
        )}
        {runtime && (
          <TextField
            size="small"
            label="Website URL"
            value={form.runtimeTargetUrl}
            placeholder={target || 'https://'}
            onChange={e => change({ runtimeTargetUrl: e.target.value })}
          />
        )}
        {image && (
          <TextField
            size="small"
            label="Container image"
            value={form.containerImageRef}
            onChange={e => change({ containerImageRef: e.target.value })}
          />
        )}
        <Typography variant="h4" component="h2">
          {full ? 'Included checks' : 'Choose checks'}
        </Typography>
        <Box
          sx={{
            display: 'grid',
            gridTemplateColumns: { xs: '1fr', sm: 'repeat(2,minmax(0,1fr))' },
            gap: 1.25,
          }}
        >
          {checks.map(t => (
            <Stack
              direction="row"
              key={t.key}
              alignItems="center"
              component="label"
              sx={{
                borderTop: 1,
                borderColor: 'divider',
                py: 0.75,
                cursor: full ? 'default' : 'pointer',
              }}
            >
              {!full && (
                <Checkbox checked={form.toolKeys.includes(t.key)} onChange={() => toggle(t.key)} />
              )}
              <Box>
                <Typography fontWeight={600}>{purpose[t.key] || t.label}</Typography>
                <Typography variant="body2" color="text.secondary">
                  {t.label}
                </Typography>
              </Box>
            </Stack>
          ))}
        </Box>
      </Split>
    </Box>
  );
}
