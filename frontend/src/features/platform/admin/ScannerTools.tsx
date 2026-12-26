import { Button, Alert } from '@mui/material';
import { IconTool, IconPlug } from '@tabler/icons-react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

import { postJson } from '../api';
import type {
  ScannerAdminHealth,
  ScannerConnectorInstallation,
  ScannerRetentionRun,
} from '../types';

import { useRecords } from './data';
import { Records, useAdminPath } from './Records';
import { Facts, Missing, Note, Load, Confirm, More, date } from './UI';

export function ScannerHealth({ health: h }: { health: ScannerAdminHealth }) {
  const { id, detail } = useAdminPath();
  const tool = h.tools.find(t => t.key === id);
  const availability = (t: ScannerAdminHealth['tools'][number]) =>
    !t.enabled
      ? 'Disabled'
      : !h.toolAvailabilityAuthoritative
        ? 'Check worker'
        : t.executableAvailable
          ? 'Ready'
          : 'Missing';
  if (id)
    return tool ? (
      <Facts
        items={{
          Tool: tool.displayName,
          Key: tool.key,
          Availability: availability(tool),
          Executable: tool.executable,
          Target: tool.targetType,
          'Timeout (s)': tool.timeoutSeconds,
          'Requires infrastructure code': tool.requiresIac,
        }}
      />
    ) : (
      <Missing />
    );
  return (
    <>
      <Facts
        items={{
          'Execution mode': h.executionMode,
          'Local worker': h.workerEnabled,
          'Separate worker': h.separateWorkerEnabled,
          Scheduler: h.schedulerEnabled,
          Queued: h.queuedJobs,
          Running: h.runningJobs,
        }}
      />
      {!h.toolAvailabilityAuthoritative ? (
        <Alert severity="info">
          Tool availability is checked on the separate worker. This server cannot confirm it.
        </Alert>
      ) : h.tools.some(t => t.enabled && !t.executableAvailable) ? (
        <Alert severity="warning">
          Some enabled tools are missing. Check the worker before starting another review.
        </Alert>
      ) : null}
      <Records
        title="Configured tools"
        rows={h.tools.map(t => ({
          id: t.key,
          title: t.displayName || t.key,
          sub: t.targetType + ' · ' + t.timeoutSeconds + 's',
          status: availability(t),
          icon: <IconTool />,
          href: detail(t.key),
        }))}
      />
    </>
  );
}
export function Connections() {
  const { id, detail } = useAdminPath();
  const q = useRecords<ScannerConnectorInstallation[]>(
    'scanner-connectors-admin',
    '/scanner/connectors'
  );
  const c = q.data?.find(x => x.id === id);
  return (
    <Load sources={{ connections: q }}>
      {id ? (
        c ? (
          <Facts
            items={{
              Account: c.accountLogin,
              Provider: c.providerType,
              Installation: c.externalInstallationId,
              Status: c.status,
              Connected: date(c.connectedAt),
              'Last webhook': date(c.lastWebhookAt) || 'Awaiting first webhook',
              Event: c.lastWebhookEvent,
              Error: c.lastError,
            }}
          />
        ) : (
          !q.isLoading && <Missing />
        )
      ) : (
        <Records
          title="Installations"
          rows={(q.data || []).map(i => ({
            id: i.id,
            title: i.accountLogin || i.externalInstallationId,
            sub: i.providerType,
            status: i.status,
            href: detail(i.id),
            icon: <IconPlug />,
          }))}
        />
      )}
    </Load>
  );
}
export function Retention() {
  const [open, setOpen] = useState(false);
  const client = useQueryClient();
  const mutation = useMutation({
    mutationFn: (request: { dryRun: boolean; previewId?: string }) =>
      postJson<ScannerRetentionRun, typeof request>('/scanner/admin/storage/retention', request),
    onSettled: () => setOpen(false),
    onSuccess: () => client.invalidateQueries({ queryKey: ['scanner-admin-health'] }),
  });
  const result = mutation.data;
  return (
    <>
      <Note
        title="Expired scanner files"
        tone="neutral"
        action={
          <Button
            variant="contained"
            disabled={mutation.isPending}
            onClick={() => mutation.mutate({ dryRun: true })}
          >
            Preview cleanup
          </Button>
        }
      >
        Includes raw reports, imports and evidence files across all products. Previewing does not
        delete anything.
      </Note>
      {mutation.error && (
        <Alert severity="error">
          Could not confirm the operation. Preview again before proceeding.
        </Alert>
      )}
      {result && (
        <>
          <Facts
            items={{
              Result: result.dryRun ? 'Preview only' : 'Cleanup processed',
              'Eligible files': result.candidateCount,
            }}
          />
          <More title="File details">
            {result.candidates.map(c => (
              <Facts
                key={[c.sourceType, c.sourceId, c.storageKey].join(':')}
                items={{ Source: c.sourceType, 'Record ID': c.sourceId, File: c.storageKey }}
              />
            ))}
          </More>
          {result.dryRun && result.previewId && result.candidateCount > 0 && (
            <Button variant="outlined" color="error" onClick={() => setOpen(true)}>
              Review deletion
            </Button>
          )}
          {open && (
            <Confirm
              title="Delete expired files?"
              pending={mutation.isPending}
              action="Delete expired files"
              onAccept={() => {
                if (result.previewId)
                  mutation.mutate({ dryRun: false, previewId: result.previewId });
              }}
              onClose={() => setOpen(false)}
            >
              The preview found {result.candidateCount} files. Only these files can be deleted. If
              the list changes or five minutes pass, preview again. This cannot be undone.
            </Confirm>
          )}
        </>
      )}
    </>
  );
}
