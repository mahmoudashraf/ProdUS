import {
  Alert,
  Button,
  Checkbox,
  FormControlLabel,
  MenuItem,
  TextField,
  Typography,
  LinearProgress,
} from '@mui/material';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

import useAuth from '@/hooks/useAuth';
import { UserRole } from '@/types/auth';

import { getJson, postJson } from '../api';
import { errorMessageFromUnknown } from '../platformTheme';
import { ReviewPage, Next, Split } from '../technical/ReviewLayout';
import type {
  PackageModule,
  WorkspaceServiceFindingImpact,
  WorkspaceServiceAddResponse,
  ProjectWorkspace,
} from '../types';

import { fromDetail } from './Detail';
import { Estimate } from './ServiceList';
import type { Flow } from './useServices';

export default function WorkspaceScope({ f }: { f: Flow }) {
  const { spaces } = f.context;
  const [chosen, pick] = useState(spaces.length === 1 ? spaces[0]?.id : '');
  const space = spaces.find(w => w.id === chosen);
  const { hasRole } = useAuth();
  if (!hasRole([UserRole.ADMIN, UserRole.PRODUCT_OWNER, UserRole.TEAM_MANAGER]) || !f.item)
    return (
      <ReviewPage {...fromDetail(f)} title="Workspace change unavailable">
        <Typography>
          Choose an available service with permission to manage this workspace.
        </Typography>
      </ReviewPage>
    );
  return (
    <ReviewPage {...fromDetail(f)} title="Add to workspace" sub={f.product.name}>
      <Split
        aside={
          <>
            <Typography variant="h4">{f.item.name}</Typography>
            <Estimate item={f.item} />
            <Typography color="text.secondary">
              This adds a required service and a milestone. It doesn’t hire a team, accept a quote
              or change your draft.
            </Typography>
          </>
        }
      >
        {spaces.length ? (
          <>
            <TextField
              select
              label="Workspace"
              value={space?.id || ''}
              onChange={e => pick(e.target.value)}
            >
              {spaces.map(w => (
                <MenuItem key={w.id} value={w.id}>
                  {w.name}
                </MenuItem>
              ))}
            </TextField>
            {space && <Change key={space.id + f.item.id} f={f} space={space} />}
          </>
        ) : (
          <Next href={'/products/' + f.id + '?tab=workspaces'}>Go to workspaces</Next>
        )}
      </Split>
    </ReviewPage>
  );
}
function Change({ space, f }: { space: ProjectWorkspace; f: Flow }) {
  const client = useQueryClient();
  const m = f.item!;
  const path = '/workspaces/' + space.id + '/services';
  const url =
    '/products/' +
    f.id +
    '?tab=workspaces&workspace=' +
    encodeURIComponent(space.id) +
    '&workspaceView=services';
  const key = ['workspaces', space.id, 'services'];
  const scope = useQuery({ queryKey: key, queryFn: () => getJson<PackageModule[]>(path) });
  const impacts = useQuery({
    queryKey: [...key, 'finding-impact'],
    queryFn: () => getJson<WorkspaceServiceFindingImpact[]>(path + '/finding-impact'),
  });
  const impact = impacts.data?.find(i => i.serviceModuleId === m.id);
  const optional = impact?.findingsWillBeAdded || [];
  const [ids, set] = useState<string[]>([]);
  const selected = optional.filter(r => ids.includes(r.id)).map(r => r.id);
  const update = useMutation({
    retry: false,
    mutationFn: async () => {
      const payload = {
        serviceModuleId: m.id,
        required: true,
        rationale: 'Chosen from product services.',
        createMilestone: true,
        addMatchingFindings: selected.length > 0,
        ...(selected.length ? { selectedRiskThreadIds: selected } : {}),
      };
      const result = await postJson<WorkspaceServiceAddResponse, typeof payload>(path, payload);
      if (result?.service?.serviceModule?.id !== m.id)
        throw Error('Service not confirmed. Check the workspace before retrying.');
      return { result, selected };
    },
    onSettled: async () => {
      await Promise.all(
        [
          ['workspaces'],
          ['packages'],
          ['scanner-current-risks', f.id],
          ['workspace-current-risks', space.id],
          ['productization-engine', 'workspace-scanner-readiness', space.id],
        ].map(queryKey => client.invalidateQueries({ queryKey }))
      );
    },
  });
  if (update.data) {
    const { result, selected } = update.data;
    const partial = selected.some(id => !result.coveredFindings?.some(r => r.id === id));
    return (
      <>
        <Alert severity={partial ? 'warning' : 'success'}>
          {m.name} added to {space.name}.{' '}
          {partial
            ? 'Some findings were not confirmed. Review them in the workspace.'
            : result.ownerNotice}
        </Alert>
        <Next href={url}>Review workspace</Next>
      </>
    );
  }
  if (scope.isLoading || impacts.isLoading) return <LinearProgress aria-label="Checking scope" />;
  if (
    scope.isError ||
    impacts.isError ||
    !Array.isArray(scope.data) ||
    !Array.isArray(impacts.data)
  )
    return (
      <Alert
        severity="warning"
        action={
          <Button
            onClick={() => {
              void scope.refetch();
              void impacts.refetch();
            }}
          >
            Retry
          </Button>
        }
      >
        We couldn’t confirm the current scope.
      </Alert>
    );
  if (scope.data.some(s => s.serviceModule.id === m.id))
    return (
      <>
        <Typography>This service is already in {space.name}.</Typography>
        <Next href={url}>Manage service and findings</Next>
      </>
    );
  return (
    <>
      <Typography variant="h4">Include findings?</Typography>
      {optional.length ? (
        optional.map(r => (
          <FormControlLabel
            key={r.id}
            control={
              <Checkbox
                disabled={update.isPending}
                checked={selected.includes(r.id)}
                onChange={(_, on) =>
                  set(on ? [...selected, r.id] : selected.filter(id => id !== r.id))
                }
              />
            }
            label={r.title}
          />
        ))
      ) : (
        <Typography>No new matching findings to include.</Typography>
      )}
      {!!impact?.findingsExcludedFromWorkspaceCount && (
        <Typography>
          {impact.findingsExcludedFromWorkspaceCount} previously removed findings will stay out.
        </Typography>
      )}
      {update.error && <Alert severity="error">{errorMessageFromUnknown(update.error)}</Alert>}
      <Button variant="contained" disabled={update.isPending} onClick={() => update.mutate()}>
        {update.isPending
          ? 'Adding…'
          : selected.length
            ? 'Add service with ' + selected.length + ' selected'
            : 'Add service only'}
      </Button>
    </>
  );
}
