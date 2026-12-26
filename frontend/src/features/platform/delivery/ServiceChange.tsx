import { Alert, Button, Checkbox, FormControlLabel, Stack, Typography } from '@mui/material';
import { useMutation } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';

import { deleteJson, postJson } from '../api';
import { available, outcome } from '../services/model';
import { Estimate } from '../services/ServiceList';
import { ReviewPage, Split } from '../technical/ReviewLayout';
import type {
  PackageModule,
  WorkspaceServiceAddResponse,
  WorkspaceServiceFindingsUpdateResponse,
} from '../types';

import { ErrorNotice, Blocked } from './Controls';
import type { Props } from './useDelivery';

export default function ServiceChange({ w }: Props) {
  const { links: l, data: d, params } = w;
  const router = useRouter();
  const add = params.get('mode') === 'add',
    remove = params.get('mode') === 'remove';
  const id = params.get('item') || '';
  const item = d.packageModuleList.find(m => m.id === id);
  const m = add ? d.catalogModuleList.find(m => m.id === id && available(m)) : item?.serviceModule;
  const back = add
    ? l.page('services', {
        mode: 'browse',
        q: params.get('q') || '',
        category: params.get('category') || '',
        pg: params.get('pg') || '1',
      })
    : params.get('from') === 'findings'
      ? l.findings + '&task=link'
      : l.service(id);
  const impact = d.serviceFindingImpactList.find(i => i.serviceModuleId === m?.id);
  const excluded = impact?.findingsExcludedFromWorkspace || [];
  const candidates = impact?.findingsWillBeAdded || [];
  const [chosen, set] = useState<string[]>([]);
  const options = add ? candidates : [...candidates, ...excluded];
  const selected = options.filter(r => chosen.includes(r.id)).map(r => r.id);
  const attached = new Map(
    [
      ...w.risks.filter(r => r.recommendedModule?.id === m?.id),
      ...(impact?.findingsAlreadyInWorkspace || []),
    ].map(r => [r.id, r.title])
  );
  const included = excluded.some(r => selected.includes(r.id));
  if (remove)
    for (const n of w.notes ?? [])
      if (n.tasks.some(t => t.link?.module === id)) attached.set('note:' + n.id, n.title);
  const update = useMutation({
    retry: false,
    mutationFn: async () => {
      if (!m || !w.manage) throw Error('Service unavailable.');
      const path = w.path + '/services';
      if (remove) {
        const result = await deleteJson<PackageModule[]>(path + '/' + id);
        if (!Array.isArray(result) || result.some(row => row.id === id))
          throw Error('Removal not confirmed. Check workspace services.');
        return l.services;
      }
      if (add) {
        const result = await postJson<WorkspaceServiceAddResponse, object>(path, {
          serviceModuleId: m.id,
          required: true,
          rationale: 'Chosen in this workspace.',
          createMilestone: true,
          addMatchingFindings: selected.length > 0,
          ...(selected.length ? { selectedRiskThreadIds: selected } : {}),
        });
        if (
          !result?.service?.id ||
          result.service.serviceModule?.id !== m.id ||
          selected.some(id => !result.coveredFindings?.some(f => f.id === id))
        )
          throw Error('Not all changes were confirmed. Review services before trying again.');
        return l.service(result.service.id);
      }
      if (!selected.length) throw Error('Choose a finding first.');
      const result = await postJson<WorkspaceServiceFindingsUpdateResponse, object>(
        path + '/' + m.id + '/findings',
        {
          riskThreadIds: selected,
          includeExcluded: included,
          note: 'Selected in workspace services.',
        }
      );
      if (selected.some(id => !result.findings?.some(f => f.id === id)))
        throw Error('Not all findings were confirmed.');
      return l.service(id);
    },
    onSuccess: async target => {
      await w.refresh();
      router.replace(target);
    },
    onError: () => w.refresh(),
  });
  return (
    <ReviewPage
      parent={back}
      back={
        add
          ? 'Browse services'
          : params.get('from') === 'findings'
            ? 'Link a finding'
            : 'Service details'
      }
      title={remove ? 'Remove service?' : add ? 'Add to workspace' : 'Include findings'}
      sub={w.workspace.name}
    >
      {!w.manage || w.unavailable('service links', 'findings') ? (
        <Blocked w={w} />
      ) : !m || (add && d.packageModuleList.some(i => i.serviceModule.id === m.id)) ? (
        <Alert severity="info">
          This change is no longer available. Review the current services.
        </Alert>
      ) : (
        <Split
          aside={
            <>
              <Typography variant="h4">Scope</Typography>
              <Typography>
                {w.product.name} · {w.workspace.name}
              </Typography>
              <Typography>
                {remove
                  ? attached.size + ' linked findings leave this workspace'
                  : selected.length
                    ? selected.length + ' selected'
                    : 'No findings will be added'}
              </Typography>
              {m.expectedDeliverables && (
                <Typography>Deliverables: {m.expectedDeliverables}</Typography>
              )}
              {m.suggestedTeamRoles && (
                <Typography>Suggested help: {m.suggestedTeamRoles}</Typography>
              )}
            </>
          }
        >
          <Typography variant="h4">{m.name}</Typography>
          <Typography>{outcome(m)}</Typography>
          <Estimate item={m} />
          {m.humanReviewRequired && <Typography>Human review required</Typography>}
          {remove ? (
            <>
              <Alert severity="warning">
                Removing the service takes its included findings out of this workspace. The product
                keeps the findings and their history. Existing milestones stay in delivery.
              </Alert>
              <Typography fontWeight={600}>Linked findings ({attached.size})</Typography>
              {[...attached].map(([key, title]) => (
                <Typography key={key}>{title}</Typography>
              ))}
            </>
          ) : (
            <>
              {add && (
                <Typography>
                  This adds a required service and a milestone. It does not hire anyone or commit
                  you to a price.
                </Typography>
              )}
              <Typography variant="h4">
                {options.length ? 'Choose findings to include' : 'No additional findings available'}
              </Typography>
              {add && !!excluded.length && (
                <Typography>
                  {excluded.length} previously removed findings will stay out. You can restore them
                  from service details.
                </Typography>
              )}
              {options.map(r => (
                <FormControlLabel
                  key={r.id}
                  label={r.title + (excluded.includes(r) ? ' · Previously removed' : '')}
                  control={
                    <Checkbox
                      checked={selected.includes(r.id)}
                      disabled={update.isPending}
                      onChange={(_, on) =>
                        set(on ? [...chosen, r.id] : chosen.filter(i => i !== r.id))
                      }
                    />
                  }
                />
              ))}
            </>
          )}
          <ErrorNotice error={update.error} />
          <Stack direction="row" gap={1} flexWrap="wrap">
            <Button
              variant="contained"
              color={remove ? 'error' : 'primary'}
              disabled={
                update.isPending || update.isSuccess || (!remove && !add && !selected.length)
              }
              onClick={() => update.mutate()}
            >
              {remove
                ? 'Confirm removal'
                : add
                  ? selected.length
                    ? 'Add service with ' + selected.length + ' selected'
                    : 'Add service only'
                  : included
                    ? 'Restore and include selected'
                    : 'Include selected'}
            </Button>
            <Button component={Link} href={back} disabled={update.isPending}>
              Cancel
            </Button>
          </Stack>
        </Split>
      )}
    </ReviewPage>
  );
}
