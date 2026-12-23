'use client';
import { Alert, Button, Stack, Typography } from '@mui/material';
import {
  IconBriefcase,
  IconClipboardCheck,
  IconFolder,
  IconMessage,
  IconListCheck,
} from '@tabler/icons-react';
import { useQueries, useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';

import useAuth from '@/hooks/useAuth';

import { getJson } from '../platform/api';
import { assigned } from '../platform/delivery/model';
import { useHomeCapabilities } from '../platform/home/useHomeData';
import { formatLabel } from '../platform/PlatformComponents';
import { open, rank, statuses } from '../platform/technical/reviews';
import type {
  PackageModule,
  ProjectWorkspace,
  ScannerRiskSummary,
  ScannerRiskThread,
} from '../platform/types';

import AssignmentList from './AssignmentList';
import { Empty, Next, Row, Screen, Section, State, root, Focus, Note } from './NetworkUI';
import { WorkEvidence, WorkspaceDiscussion } from './WorkContext';

const work = root + '/work';
const destination = (w: ProjectWorkspace) => work + '?workspace=' + encodeURIComponent(w.id);

function useSpaces() {
  const { user } = useAuth();
  return useQuery({
    queryKey: ['network', 'workspaces', user?.id],
    queryFn: () => getJson<ProjectWorkspace[]>('/workspaces'),
    enabled: !!user,
    retry: false,
    staleTime: 15000,
  });
}
function useItems(spaces: ProjectWorkspace[]) {
  const { user } = useAuth();
  const options = { retry: false, staleTime: 15000 };
  const services = useQueries({
    queries: spaces.map(w => ({
      ...options,
      queryKey: ['network', 'services', user?.id, w.id],
      queryFn: () =>
        getJson<PackageModule[]>('/workspaces/' + encodeURIComponent(w.id) + '/services'),
    })),
  });
  const findings = useQueries({
    queries: spaces.map(w => ({
      ...options,
      queryKey: ['network', 'findings', user?.id, w.id],
      queryFn: async () => {
        const result = await getJson<ScannerRiskSummary>(
          '/workspaces/' + encodeURIComponent(w.id) + '/scanner/risks/current'
        );
        const risks = assigned(
          result,
          w.packageInstance?.productProfile?.id || result.productProfileId,
          w.id
        );
        if (!risks) throw Error('Check the selected workspace.');
        return risks.sort(rank);
      },
    })),
  });
  return spaces.map((w, i) => ({ w, services: services[i]!, findings: findings[i]! }));
}
function Finding({ w, r }: { w: ProjectWorkspace; r: ScannerRiskThread }) {
  return (
    <Row
      href={destination(w) + '&finding=' + encodeURIComponent(r.id)}
      icon={<IconClipboardCheck />}
      title={r.title}
      hint={[w.name, r.recommendedModule?.name, statuses[r.currentState]]
        .filter(Boolean)
        .join(' · ')}
    />
  );
}
function Service({ w, m }: { w: ProjectWorkspace; m: PackageModule }) {
  return (
    <Row
      href={destination(w) + '&service=' + encodeURIComponent(m.id)}
      icon={<IconBriefcase />}
      title={m.serviceModule.name}
      hint={w.name + ' · ' + formatLabel(m.status)}
    />
  );
}
export function Assignments({ preview = false }: { preview?: boolean }) {
  const { user } = useAuth();
  const spaces = useSpaces();
  const active = (spaces.isError ? [] : spaces.data || []).filter(
    w => !['CLOSED', 'DELIVERED'].includes(w.status)
  );
  const flags = useHomeCapabilities();
  const paged = flags.data?.assignments;
  const items = useItems(paged || flags.isLoading ? [] : active);
  const tasks = items.flatMap(({ w, services, findings }) => [
    ...(findings.isError ? [] : findings.data || [])
      .filter(r => open(r) && r.owner?.id === user?.id)
      .map(r => <Finding key={w.id + r.id} w={w} r={r} />),
    ...(services.isError ? [] : services.data || [])
      .filter(m => m.owner?.id === user?.id && m.status !== 'ACCEPTED')
      .map(m => <Service key={w.id + m.id} w={w} m={m} />),
  ]);
  const queries = items.flatMap(i => [i.services, i.findings]);
  const pending = queries.some(q => q.isLoading);
  const missing = queries.filter(q => q.isError);
  return (
    <State query={spaces} label="your workspaces">
      <Section title="Assigned to me" {...(preview ? { href: work, label: 'My work' } : {})}>
        {paged ? (
          <AssignmentList preview={preview} />
        ) : flags.isLoading ? (
          <Empty>Checking assignments...</Empty>
        ) : (
          <>
            {missing.length > 0 && (
              <Alert
                severity="warning"
                action={
                  <Button color="inherit" onClick={() => missing.forEach(q => void q.refetch())}>
                    Retry
                  </Button>
                }
              >
                Some assignments are unavailable.
              </Alert>
            )}
            {preview ? tasks.slice(0, 3) : tasks}
            {pending ? (
              <Empty>Checking assignments...</Empty>
            ) : (
              !tasks.length && !missing.length && <Empty>No open assignments.</Empty>
            )}
          </>
        )}
      </Section>
      {!preview && (
        <Section title="My workspaces">
          {spaces.data?.map(w => (
            <Row
              key={w.id}
              icon={<IconFolder />}
              title={w.name}
              hint={[w.packageInstance?.productProfile?.name, formatLabel(w.status)]
                .filter(Boolean)
                .join(' · ')}
              href={destination(w)}
            />
          ))}
          {!spaces.data?.length && <Empty>No workspaces yet.</Empty>}
        </Section>
      )}
    </State>
  );
}
function Space({ w }: { w: ProjectWorkspace }) {
  const params = useSearchParams();
  const finding = params?.get('finding');
  const service = params?.get('service');
  const mode = params?.get('mode');
  const { services, findings } = useItems([w])[0]!;
  const r = findings.data?.find(row => row.id === finding);
  const m = services.data?.find(row => row.id === service);
  const here =
    destination(w) +
    (finding
      ? '&finding=' + encodeURIComponent(finding)
      : service
        ? '&service=' + encodeURIComponent(service)
        : '');
  const title = r?.title || m?.serviceModule.name || w.name;
  const back = mode ? title : finding || service ? w.name : 'My work';
  const visible = (!finding || (r && !findings.isError)) && (!service || (m && !services.isError));
  const href = '/workspaces?workspace=' + encodeURIComponent(w.id);
  return (
    <Screen
      title={mode === 'evidence' ? 'Evidence' : mode === 'chat' ? 'Workspace discussion' : title}
      parent={mode ? here : finding || service ? destination(w) : work}
      back={back}
    >
      <Typography color="text.secondary">
        {[w.packageInstance?.productProfile?.name, w.name, formatLabel(w.status)]
          .filter(Boolean)
          .join(' / ')}
      </Typography>
      {!visible ? (
        <State query={finding ? findings : services} label="your assignment">
          <Empty>This assignment is no longer in this workspace.</Empty>
        </State>
      ) : mode === 'chat' ? (
        <WorkspaceDiscussion workspace={w.id} topic={r?.id} />
      ) : mode === 'evidence' ? (
        <WorkEvidence w={w} risk={r} parent={here} />
      ) : (
        <>
          {r || m ? (
            <Focus
              kicker={r ? statuses[r.currentState] : formatLabel(m!.status)}
              title={r?.recommendedModule?.name || m?.serviceModule.name || 'Finding'}
            >
              <Note title="Assigned to">{r?.owner?.email || m?.owner?.email || 'Unassigned'}</Note>
              <Typography>
                {r?.businessRisk || r?.description || m?.rationale || m?.serviceModule.description}
              </Typography>
              {(r?.ownerNote || m?.ownerNote) && (
                <Note title="Assignment note">{r?.ownerNote || m?.ownerNote}</Note>
              )}
              {m?.deliverables && <Note title="Deliverables">{m.deliverables}</Note>}
              {m?.acceptanceCriteria && (
                <Note title="Acceptance criteria">{m.acceptanceCriteria}</Note>
              )}
              {r?.evidenceRequired && <Note title="Evidence needed">{r.evidenceRequired}</Note>}
              <Next href={here + '&mode=evidence'}>
                {r ? 'Review evidence' : 'Workspace evidence'}
              </Next>
            </Focus>
          ) : (
            <State query={services} label="services">
              <Section title="Services">
                {services.data?.map(item => (
                  <Service key={item.id} w={w} m={item} />
                ))}
                {!services.data?.length && <Empty>No services yet.</Empty>}
              </Section>
            </State>
          )}
          {!finding && (
            <State query={findings} label="findings">
              <Section title={m ? 'Related findings' : 'Findings'}>
                {findings.data
                  ?.filter(i => !m || m.serviceModule.id === i.recommendedModule?.id)
                  .map(i => (
                    <Finding key={i.id} r={i} w={w} />
                  ))}
                {!findings.data?.some(
                  i => !m || m.serviceModule.id === i.recommendedModule?.id
                ) && <Empty>No linked findings.</Empty>}
              </Section>
            </State>
          )}
          <Stack>
            <Row
              icon={<IconMessage />}
              title="Discuss with workspace"
              hint={r ? 'Link this finding to your message' : w.name}
              href={here + '&mode=chat'}
            />
            <Row
              icon={<IconListCheck />}
              title="Open workspace"
              hint="Delivery, milestones and proof"
              href={href}
            />
          </Stack>
        </>
      )}
    </Screen>
  );
}
export default function Work() {
  const id = useSearchParams()?.get('workspace');
  const spaces = useSpaces();
  const w = spaces.data?.find(i => i.id === id);
  if (id)
    return w && !spaces.isError ? (
      <Space key={id} w={w} />
    ) : (
      <Screen title="Workspace" back="My work" parent={work}>
        <State query={spaces} label="workspaces">
          <Empty>This workspace is no longer available.</Empty>
        </State>
      </Screen>
    );
  return (
    <Screen
      title="My work"
      action={
        <Button component={Link} href="/dashboard?tools=delivery">
          Delivery tools
        </Button>
      }
    >
      <Assignments />
    </Screen>
  );
}
