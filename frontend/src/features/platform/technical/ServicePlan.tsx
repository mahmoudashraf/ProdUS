import {
  Alert,
  Autocomplete,
  Box,
  Button,
  MenuItem,
  Stack,
  TextField,
  type TextFieldProps,
  Typography,
} from '@mui/material';
import { IconClipboardCheck, IconUsers } from '@tabler/icons-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { deleteJson, getJson, postJson } from '../api';
import { errorMessageFromUnknown } from '../platformTheme';
import { useHomeCapabilities } from '../home/useHomeData';
import { findingSpecialist, pathFor } from '../journey/journey';
import { serviceUrl } from '../services/model';
import type { PackageModule, ProjectWorkspace, ServiceModule } from '../types';
import type { DetailProps } from './FindingDetails';
import { ReviewPage, Focus, Split, Next } from './ReviewLayout';
import { assignFinding } from './serviceScope';
import SavedSecurityFix from './SavedSecurityFix';

function Terms({ service: m }: { service: ServiceModule }) {
  return (
    <Stack spacing={0.75}>
      <Typography fontWeight={600}>{m.name}</Typography>
      <Typography color="text.secondary">
        {m.expectedDeliverables || m.ownerOutcome || m.description}
      </Typography>
      <Typography variant="body2">
        Full service estimate: {m.priceRange || 'Quote needed'} ·{' '}
        {m.timelineRange || 'Timing to confirm'}
      </Typography>
      {(m.priceRange || m.timelineRange) && (
        <Typography variant="body2" color="text.secondary">
          This is not a quote for the individual fix.
        </Typography>
      )}
    </Stack>
  );
}
export function ExpertHelp({
  risk,
  href,
  summary,
  modules,
  serviceId,
}: {
  risk: DetailProps['risk'];
  href: string;
  summary: DetailProps['summary'];
  modules: ServiceModule[];
  serviceId: string | null;
}) {
  const service = modules.find(m => m.id === serviceId) || risk.recommendedModule;
  const caps = useHomeCapabilities();
  const help = new URLSearchParams({ step: 'help', from: 'technical', finding: risk.id });
  const from = new URLSearchParams(href.split('?')[1]);
  for (const [source, target] of [
    ['origin', 'returnTo'],
    ['page', 'riskPage'],
    ['show', 'show'],
    ['fromRun', 'fromRun'],
  ] as const) {
    const value = from.get(source);
    if (value) help.set(target, value);
  }
  if (service) help.set('serviceId', service.id);
  const specialist = findingSpecialist(
    service?.suggestedTeamRoles,
    risk.readinessArea,
    service?.name
  );
  help.set('specialist', specialist);
  return (
    <ReviewPage title="Expert help" parent={href} back="Finding" sub={risk.title}>
      <Split
        aside={
          <>
            {service ? (
              <Terms service={service} />
            ) : (
              <Typography>Choose a service to see an estimate.</Typography>
            )}
            <Button
              component={Link}
              href={
                href +
                '&task=service' +
                (service ? '&serviceId=' + encodeURIComponent(service.id) : '')
              }
            >
              Review service
            </Button>
          </>
        }
      >
        <Focus
          title={specialist}
          kicker={
            <>
              <IconUsers size={18} />
              Who can help
            </>
          }
        >
          {service?.suggestedTeamRoles && service.suggestedTeamRoles !== specialist && (
            <Typography variant="body2">Suggested team: {service.suggestedTeamRoles}</Typography>
          )}
          <Typography>{risk.businessRisk || risk.description || service?.ownerOutcome}</Typography>
          {caps.data?.enabled && caps.data.help ? (
            <Next href={pathFor(summary.product.id) + '?' + help}>Compare help options</Next>
          ) : (
            <Next href="/solo-experts">Browse experts</Next>
          )}
        </Focus>
        <Typography variant="body2">
          No request has been sent. Agree on the cost and timing before work starts.
        </Typography>
      </Split>
    </ReviewPage>
  );
}
export default function ServicePlan({
  risk,
  spaces,
  summary,
  href,
  links,
  modules,
  remove = false,
  initialServiceId,
}: DetailProps & { modules: ServiceModule[]; remove?: boolean; initialServiceId?: string | null }) {
  const router = useRouter(),
    client = useQueryClient();
  const active = spaces.filter(w => !['CLOSED', 'DELIVERED'].includes(w.status));
  const [space, setSpace] = useState(risk.workspaceId || '');
  const [name, setName] = useState('');
  const [serviceId, setService] = useState(initialServiceId || risk.recommendedModule?.id || '');
  const from = new URLSearchParams(href.split('?')[1]);
  const [created, setCreated] = useState<ProjectWorkspace>();
  const choices = created && !active.some(w => w.id === created.id) ? [...active, created] : active;
  const workspace = choices.find(w => w.id === space);
  const scope = useQuery({
    queryKey: ['workspaces', workspace?.id, 'services'],
    enabled: !!workspace,
    retry: false,
    queryFn: () => getJson<PackageModule[]>('/workspaces/' + space + '/services'),
  });
  const existing = scope.data?.find(m => m.serviceModule.id === serviceId);
  const options = Array.from(
    new Map(
      [
        ...modules.filter(m => m.active && m.visible),
        ...(scope.data || []).map(m => m.serviceModule),
        ...(risk.recommendedModule ? [risk.recommendedModule] : []),
      ].map(m => [m.id, m])
    ).values()
  );
  const service = options.find(m => m.id === serviceId);
  const same = !!risk.workspaceId && !!existing && risk.recommendedModule?.id === serviceId;
  const create = useMutation({
    mutationFn: () =>
      postJson<ProjectWorkspace, object>('/workspaces', {
        productProfileId: summary.product.id,
        name: name.trim(),
        status: 'ACTIVE_DELIVERY',
      }),
    onSuccess: w => {
      setCreated(w);
      setSpace(w.id);
      void client.invalidateQueries({ queryKey: ['workspaces'] });
    },
  });
  const save = useMutation({
    mutationFn: async () => {
      if (!workspace) throw Error('Choose an active workspace.');
      if (remove) {
        await deleteJson('/scanner/risks/' + risk.id + '/workspace');
        return;
      }
      if (!service || !scope.isSuccess) throw Error('Choose a service.');
      await assignFinding(risk, workspace.id, service.id, !!existing);
    },
    onSettled: async (_, error) => {
      await Promise.all(
        [
          ['workspaces'],
          ['workspace-current-risks', space],
          ['scanner-current-risks', summary.product.id],
          ['scanner-summary', summary.product.id],
          ['productization-engine', 'workspace-scanner-readiness', space],
          ['package-modules'],
        ].map(queryKey => client.invalidateQueries({ queryKey }))
      );
      if (!error) router.replace(href);
    },
  });
  const busy = save.isPending || save.isSuccess || create.isPending;
  return (
    <ReviewPage
      parent={href}
      back="Finding"
      title={
        remove ? 'Remove from workspace?' : risk.workspaceId ? 'Change service' : 'Plan this fix'
      }
      sub={risk.title}
    >
      {save.isError && (
        <Alert severity="warning">
          {errorMessageFromUnknown(save.error, 'Could not confirm the change.')} Check the refreshed
          service and workspace before retrying.
        </Alert>
      )}
      {remove ? (
        <Stack gap={2}>
          <Typography>
            Remove this finding from {workspace?.name || 'the workspace'} only. Its service, product
            evidence and review history stay available. You can add it again later.
          </Typography>
          <Button
            color="error"
            variant="outlined"
            disabled={!workspace || busy || !risk.workspaceId}
            onClick={() => save.mutate()}
          >
            Remove finding
          </Button>
        </Stack>
      ) : (
        <Split
          aside={
            <>
              <Focus
                kicker={
                  <>
                    <IconClipboardCheck size={18} />
                    Before you confirm
                  </>
                }
                title={
                  same ? 'Already included' : existing ? 'Use existing service' : 'Service scope'
                }
              >
                {workspace && service && scope.isSuccess ? (
                  <Typography>
                    {same
                      ? 'This finding is already under ' +
                        service.name +
                        ' in ' +
                        workspace.name +
                        '.'
                      : (existing ? 'Use ' : 'Add ') +
                        service.name +
                        (existing ? '' : ' and a milestone') +
                        ' in ' +
                        workspace.name +
                        '. ' +
                        (risk.workspaceId
                          ? 'Move only this finding. Its previous service stays in scope.'
                          : 'Include only this finding, even if previously removed.')}
                  </Typography>
                ) : (
                  <Typography>
                    Choose a service and an active workspace for this finding.
                  </Typography>
                )}

                {same && workspace ? (
                  <Next href={links.scopedWorkspace(workspace.id, href)}>Open workspace</Next>
                ) : (
                  <Button
                    variant="contained"
                    disabled={
                      busy || !workspace || !service || !scope.isSuccess || scope.isFetching
                    }
                    onClick={() => save.mutate()}
                    sx={{ minHeight: 44 }}
                  >
                    {save.isPending
                      ? 'Saving...'
                      : risk.workspaceId
                        ? 'Confirm change'
                        : existing
                          ? 'Include finding'
                          : 'Add service & finding'}
                  </Button>
                )}
              </Focus>
              <Typography variant="body2">No one is hired or charged.</Typography>
              {risk.workspaceId && (
                <Button component={Link} href={href + '&task=remove'} color="error">
                  Remove from workspace
                </Button>
              )}
            </>
          }
        >
          <SavedSecurityFix risk={risk} />
          <Autocomplete
            options={options}
            disabled={busy}
            getOptionLabel={m => m.name}
            value={service || null}
            isOptionEqualToValue={(a, b) => a.id === b.id}
            onChange={(_, v) => setService(v?.id || '')}
            renderInput={params => (
              <TextField {...(params as TextFieldProps)} size="medium" label="Service" />
            )}
          />
          {service && <Terms service={service} />}
          {service?.active && service.visible && (
            <Button
              component={Link}
              href={serviceUrl(summary.product.id, 'detail', {
                serviceId: service.id,
                source: 'finding',
                risk: risk.id,
                returnTo: from.get('origin') || '',
                ...(from.get('fromRun') ? { fromRun: from.get('fromRun')! } : {}),
                show: from.get('show') || '',
                riskPage: from.get('page') || '1',
              })}
            >
              View service
            </Button>
          )}
          {risk.workspaceId ? (
            <Typography>Workspace: {workspace?.name || 'No longer active'}</Typography>
          ) : (
            <TextField
              label="Workspace"
              select
              value={space}
              disabled={busy}
              onChange={e => setSpace(e.target.value)}
            >
              {choices.map(w => (
                <MenuItem key={w.id} value={w.id}>
                  {w.name}
                </MenuItem>
              ))}
              <MenuItem value="new">Create a workspace</MenuItem>
            </TextField>
          )}
          {space === 'new' && (
            <Box>
              <TextField
                fullWidth
                label="Workspace name"
                value={name}
                onChange={e => setName(e.target.value)}
                disabled={busy}
              />
              <Button onClick={() => create.mutate()} disabled={busy || !name.trim()}>
                Create empty workspace
              </Button>
              {create.isError && (
                <Alert severity="error">
                  Workspace creation was not confirmed. Check the list before trying again.
                </Alert>
              )}
            </Box>
          )}
          {scope.isError && (
            <Alert
              severity="error"
              action={<Button onClick={() => void scope.refetch()}>Retry</Button>}
            >
              We could not load this workspace’s services.
            </Alert>
          )}
          {service && (
            <Button
              component={Link}
              href={href + '&task=help&serviceId=' + encodeURIComponent(service.id)}
              sx={{ alignSelf: 'start' }}
            >
              Explore expert help
            </Button>
          )}
        </Split>
      )}
    </ReviewPage>
  );
}
