'use client';
import { ButtonBase, Stack, Typography } from '@mui/material';
import { IconArrowRight, IconFolder, IconUser } from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';

import { getJson } from './api';
import { person } from './delivery/model';
import { useAssignedFindings } from './delivery/useAssignedFindings';
import { formatLabel } from './PlatformComponents';
import { open, rank, blocker } from './technical/reviews';
import type { PackageModule, ProjectWorkspace, WorkspaceParticipant } from './types';

const next: Record<ProjectWorkspace['status'], string> = {
  DRAFT_PACKAGE: 'Choose services',
  AWAITING_TEAM_PROPOSAL: 'Review team options',
  SCOPE_NEGOTIATION: 'Confirm the scope',
  ACTIVE_DELIVERY: 'Review progress',
  BLOCKED: 'Review blockers',
  MILESTONE_REVIEW: 'Review delivery',
  DELIVERED: 'Review handoff',
  SUPPORT_HANDOFF: 'View support details',
  CLOSED: 'View delivery records',
};
export default function WorkspaceScope({
  workspace: w,
  list,
}: {
  workspace: ProjectWorkspace;
  list: string;
}) {
  const services = useQuery({
    queryKey: ['workspaces', w.id, 'services'],
    queryFn: () => getJson<PackageModule[]>('/workspaces/' + w.id + '/services'),
    staleTime: 30000,
    retry: false,
  });
  const people = useQuery({
    queryKey: ['workspaces', w.id, 'participants'],
    queryFn: () => getJson<WorkspaceParticipant[]>('/workspaces/' + w.id + '/participants'),
    staleTime: 30000,
    retry: false,
  });
  const findings = useAssignedFindings(w.packageInstance?.productProfile?.id || '', w.id);
  const issue = findings.data?.groups
    .flatMap(g => g.risks)
    .filter(open)
    .sort(rank)[0];
  const active = people.data?.filter(p => p.active);
  const lead =
    active?.find(p => p.role === 'TEAM_LEAD') ||
    active?.find(p => p.role === 'COORDINATOR') ||
    active?.find(p => p.role === 'OWNER');
  const items = services.data || [];
  const action =
    w.status === 'CLOSED'
      ? next.CLOSED
      : findings.isError
        ? 'Review missing details'
        : issue?.currentState === 'READY_TO_CHECK'
          ? 'Check fix: ' + issue.title
          : issue && blocker(issue)
            ? 'Review blocker: ' + issue.title
            : w.status === 'ACTIVE_DELIVERY' && services.isSuccess
              ? !items.length
                ? 'Add a service'
                : items.some(m => m.status === 'BLOCKED')
                  ? 'Review blocked work'
                  : items.some(m => !m.owner)
                    ? 'Choose who leads the work'
                    : next[w.status]
              : next[w.status];
  const plan = w.packageInstance;
  return (
    <ButtonBase
      component={Link}
      href={list + '&workspace=' + encodeURIComponent(w.id)}
      sx={{
        border: 1,
        borderRadius: '8px',
        borderColor: 'divider',
        p: 2.5,
        textAlign: 'left',
        alignItems: 'stretch',
        '&:hover,&:focus-visible': { borderColor: 'primary.main', bgcolor: 'action.hover' },
      }}
    >
      <Stack width="100%" gap={1.25} minWidth={0}>
        <Stack
          direction="row"
          alignItems="center"
          justifyContent="space-between"
          gap={1}
          color="text.secondary"
        >
          <IconFolder size={22} />
          <Typography
            variant="body2"
            fontWeight={600}
            color={w.status === 'BLOCKED' ? 'error.dark' : 'text.secondary'}
          >
            {formatLabel(w.status)}
          </Typography>
        </Stack>
        <Typography variant="h3">{w.name}</Typography>
        <Typography color="text.secondary">
          {services.isError
            ? 'Service list unavailable'
            : services.isLoading
              ? 'Checking services…'
              : items.length
                ? items
                    .slice(0, 2)
                    .map(m => m.serviceModule.name)
                    .join(' · ') + (items.length > 2 ? ' + ' + (items.length - 2) + ' more' : '')
                : 'No services yet'}
        </Typography>
        <Stack direction="row" alignItems="center" gap={1}>
          <IconUser size={17} />
          {people.isError
            ? 'People unavailable'
            : people.isLoading
              ? 'Checking people…'
              : lead
                ? person(lead.user) + ' · ' + formatLabel(lead.role)
                : 'No lead assigned'}
        </Stack>
        {plan && (
          <Typography variant="body2" color="text.secondary">
            {[
              plan.name !== w.name && plan.name,
              plan.status && plan.status !== w.status && 'Plan: ' + formatLabel(plan.status),
              plan.productProfile?.businessStage && formatLabel(plan.productProfile.businessStage),
            ]
              .filter(Boolean)
              .join(' · ')}
          </Typography>
        )}
        <Stack flex={1} justifyContent="flex-end">
          <Stack
            direction="row"
            alignItems="center"
            justifyContent="space-between"
            pt={1.5}
            borderTop={1}
            borderColor="divider"
            fontWeight={600}
          >
            {action}
            <IconArrowRight size={19} />
          </Stack>
        </Stack>
      </Stack>
    </ButtonBase>
  );
}
