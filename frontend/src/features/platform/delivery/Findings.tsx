import { Button, MenuItem, TextField, Typography, Stack, Box } from '@mui/material';
import { IconClock, IconListCheck, IconScan } from '@tabler/icons-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';

import { pages } from '../services/model';
import { Pager } from '../services/ServiceList';
import { Next, ReviewPage, Row, Split } from '../technical/ReviewLayout';
import { NoteRow } from '../technical/ReviewNote';
import { matchesNote } from '../technical/reviewNotes';
import { filters, filterFor, open, rank, reviewsFor } from '../technical/reviews';
import WorkspaceFinding from '../technical/WorkspaceFinding';

import Checks from './Checks';
import { RiskRow } from './Rows';
import type { Props } from './useDelivery';

export default function Findings({ w }: Props) {
  const { links: l, params: p, risks, workspace } = w;
  const router = useRouter();
  const task = p.get('task');
  const id = p.get('finding');
  const filter = filterFor(p.get('show'));
  const scope = p.get('scope') || '';
  const services = w.data.packageModuleList;
  const list = (show: string, scope: string, page = '1') =>
    l.proof('findings', { show, scope, page });
  const selected = risks.filter(
    r => (!scope || r.recommendedModule?.id === scope) && filters[filter](r)
  );
  const notes = (w.notes ?? []).filter(
    n =>
      matchesNote(n, filter) &&
      n.tasks.some(t => t.link?.workspace === workspace.id && (!scope || scope === t.link.service))
  );
  const result = pages(
    [...notes, ...selected.sort(rank)],
    p.get('page') || '1',
    8
  );
  const base = list(filter, scope, String(result.index));
  const ready = selected.filter(r => r.currentState === 'READY_TO_CHECK');
  const available = selected.filter(open);
  const check = base + '&task=check';
  const missingScans = w.unavailable('findings');
  if (missingScans && (task || id))
    return (
      <ReviewPage parent={l.home} back={workspace.name} title="Findings">
        <Typography>Assigned findings could not be confirmed.</Typography>
      </ReviewPage>
    );
  if (task === 'link' && w.manage) {
    const choices = services
      .map(item => ({
        item,
        impact: w.data.serviceFindingImpactList.find(
          s => s.serviceModuleId === item.serviceModule.id
        ),
      }))
      .filter(
        ({ impact }) =>
          impact &&
          (impact.findingsWillBeAdded.length || impact.findingsExcludedFromWorkspace.length)
      );
    return (
      <ReviewPage parent={base} back="Findings" title="Link a finding" sub={workspace.name}>
        {!w.unavailable('services', 'service links') && (
          <>
            {choices.map(({ item, impact }) => (
              <Row
                key={item.id}
                icon={<IconListCheck />}
                href={l.service(item.id, 'include') + '&from=findings'}
                title={item.serviceModule.name}
                hint={
                  impact!.findingsWillBeAdded.length +
                  ' available · ' +
                  impact!.findingsExcludedFromWorkspace.length +
                  ' previously removed'
                }
              />
            ))}
            {!choices.length && (
              <Typography>
                {services.length
                  ? 'No matching findings for the services here.'
                  : 'Choose a service to include its findings.'}
              </Typography>
            )}
            <Row
              icon={<IconListCheck />}
              href={l.catalog}
              title="Browse services"
              hint="Choose a service and the findings to include"
            />
            <Row
              icon={<IconScan />}
              href={reviewsFor(w.product.id).list()}
              title="Product findings"
              hint="Review all findings and their suggested services"
            />
          </>
        )}
      </ReviewPage>
    );
  }
  if (task === 'progress' || task === 'check')
    return (
      <Checks
        w={w}
        back={base}
        targets={
          id ? risks.filter(r => r.id === id) : p.get('batch') === 'ready' ? ready : available
        }
      />
    );
  if (id) return <WorkspaceFinding w={w} list={base} id={id} />;
  return (
    <ReviewPage
      parent={l.home}
      back={workspace.name}
      title="Findings"
      action={
        w.checking ? (
          <Next href={l.progress}>Follow progress</Next>
        ) : w.check && available.length > 0 ? (
          <Next href={check}>{scope ? 'Check service fixes' : 'Check fixes'}</Next>
        ) : null
      }
    >
      <Split
        aside={
          <>
            {w.manage && !missingScans && (
              <Row
                href={base + '&task=link'}
                title="Link a finding"
                hint="Include a finding through its service"
                icon={<IconListCheck />}
              />
            )}
            {w.check && !w.checking && ready.length > 0 && ready.length !== available.length && (
              <Row
                href={check + '&batch=ready'}
                title="Check ready fixes"
                hint={ready.length + ' ready to verify'}
                icon={<IconListCheck />}
              />
            )}
            <Row
              href={l.progress}
              icon={<IconClock />}
              title="Check history"
              hint="Progress, results and limitations"
            />
            <Row
              href={l.services}
              icon={<IconListCheck />}
              title="Services"
              hint="Manage scope and responsible people"
            />
            <Row
              href={reviewsFor(w.product.id).list()}
              icon={<IconScan />}
              title="Product findings"
              hint="All findings across this product"
            />
          </>
        }
      >
        <Stack direction={{ xs: 'column', sm: 'row' }} gap={1}>
          <TextField
            fullWidth
            select
            label="Show"
            value={filter}
            onChange={e => router.replace(list(e.target.value, scope))}
          >
            {Object.keys(filters)
              .filter(k => (k !== 'Not assigned' && k !== 'In a workspace') || k === filter)
              .map(k => (
                <MenuItem key={k} value={k}>
                  {k}
                </MenuItem>
              ))}
          </TextField>
          <TextField
            fullWidth
            select
            label="Service"
            value={scope || 'all'}
            onChange={e =>
              router.replace(list(filter, e.target.value === 'all' ? '' : e.target.value))
            }
          >
            <MenuItem value="all">All services</MenuItem>
            {services.map(m => (
              <MenuItem key={m.id} value={m.serviceModule.id}>
                {m.serviceModule.name}
              </MenuItem>
            ))}
            {scope && !services.some(m => m.serviceModule.id === scope) && (
              <MenuItem value={scope}>Unavailable service</MenuItem>
            )}
          </TextField>
        </Stack>
        {missingScans && <Typography>Assigned scanner findings could not be confirmed.</Typography>}
        {risks.length || w.notes?.length ? (
          <Box>
            {result.items.map(r =>
              'tasks' in r ? (
                <NoteRow
                  key={r.id}
                  note={r}
                  href={
                    reviewsFor(w.product.id).note(r.id, filter, result.index) +
                    '&space=' +
                    encodeURIComponent(workspace.id) +
                    (scope ? '&scope=' + encodeURIComponent(scope) : '')
                  }
                />
              ) : (
                <RiskRow
                  risk={r}
                  key={r.id}
                  href={base + '&from=list&finding=' + encodeURIComponent(r.id)}
                />
              )
            )}
            {!result.items.length && (
              <Button component={Link} href={l.findings}>
                No matches. Show all findings
              </Button>
            )}
          </Box>
        ) : w.loading || missingScans || w.unavailable('review notes') ? null : (
          <Typography>
            No findings assigned yet. Add a service or include findings from an existing one.
          </Typography>
        )}
        <Pager index={result.index} count={result.count} href={pg => list(filter, scope, pg)} />
      </Split>
    </ReviewPage>
  );
}
