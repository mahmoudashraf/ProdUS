import { Typography, Button, Stack } from '@mui/material';
import {
  IconBriefcase,
  IconFlag,
  IconCircleCheck,
  IconAlertCircle,
  IconUser,
  IconUsers,
} from '@tabler/icons-react';
import Link from 'next/link';
import type { ReactNode } from 'react';

import { formatLabel } from '../PlatformComponents';
import { FindingStatus } from '../technical/Findings';
import { Row } from '../technical/ReviewLayout';
import { fixed } from '../technical/reviews';
import type {
  Milestone,
  ScannerRiskThread,
  PackageModule,
  WorkspaceParticipant,
  Team,
} from '../types';

import { person } from './model';
import type { Work } from './useDelivery';

export function Section({
  title,
  href,
  children,
}: {
  title: string;
  href?: string;
  children: ReactNode;
}) {
  return (
    <Stack minWidth={0}>
      <Stack direction="row" alignItems="center" justifyContent="space-between" gap={1} mb={0.5}>
        <Typography component="h2" variant="h4">
          {title}
        </Typography>
        {href && (
          <Button
            component={Link}
            href={href}
            aria-label={'View all ' + title.toLowerCase()}
            sx={{ minHeight: 42, color: 'text.secondary' }}
          >
            View all
          </Button>
        )}
      </Stack>
      {children}
    </Stack>
  );
}
export function RiskRow({ risk: r, href }: { risk: ScannerRiskThread; href: string }) {
  return (
    <Row
      href={href}
      before={<FindingStatus risk={r} />}
      title={r.title}
      icon={
        fixed(r) ? (
          <IconCircleCheck size={19} color="currentColor" />
        ) : (
          <IconAlertCircle size={19} />
        )
      }
      hint={[r.recommendedModule?.name, person(r.owner)].filter(Boolean).join(' · ')}
    />
  );
}
export function ScopeRow({ item, w }: { item: PackageModule; w: Work }) {
  const n =
    w.risks.filter(r => r.recommendedModule?.id === item.serviceModule.id).length +
    (w.notes ?? []).filter(n => n.tasks.some(t => t.link?.module === item.id)).length;
  return (
    <Row
      href={w.links.service(item.id)}
      icon={<IconBriefcase size={19} />}
      title={item.serviceModule.name}
      hint={[
        person(item.owner),
        formatLabel(item.status),
        !w.unavailable('findings', 'review notes') && n + ' finding' + (n === 1 ? '' : 's'),
      ]
        .filter(Boolean)
        .join(' · ')}
    />
  );
}
export function StepRow({ item, w }: { item: Milestone; w: Work }) {
  return (
    <Row
      href={w.links.milestone(item.id)}
      icon={<IconFlag size={19} />}
      title={item.title}
      hint={[
        formatLabel(item.status),
        item.dueDate &&
          'Due ' +
            new Date(item.dueDate + 'T12:00:00').toLocaleDateString('en-GB', {
              day: 'numeric',
              month: 'short',
              year: 'numeric',
            }),
      ]
        .filter(Boolean)
        .join(' · ')}
    />
  );
}
export function PersonRow({ member, w }: { member: WorkspaceParticipant; w: Work }) {
  return (
    <Row
      href={w.links.page('team', { member: member.id })}
      icon={<IconUser size={19} />}
      title={person(member.user)}
      hint={formatLabel(member.role) + (member.active ? '' : ' · Inactive')}
    />
  );
}
export function TeamRow({ team, w }: { team: Team; w: Work }) {
  const active = w.requests.filter(r => r.team?.id === team.id).length;
  return (
    <Row
      href={w.links.page('team', { team: team.id })}
      icon={<IconUsers size={19} />}
      title={team.name}
      hint={
        active
          ? 'Support team · ' + active + ' open request' + (active === 1 ? '' : 's')
          : 'Past support'
      }
    />
  );
}
