import { Button, Stack, TextField, MenuItem, Typography, Box } from '@mui/material';
import { IconBriefcase, IconFlag, IconUsers, IconAlertCircle } from '@tabler/icons-react';
import { useMutation } from '@tanstack/react-query';
import Link from 'next/link';
import { useState } from 'react';

import { putJson } from '../api';
import { formatLabel } from '../PlatformComponents';
import { searchCatalog, outcome, terms, pages, available } from '../services/model';
import { Estimate } from '../services/ServiceList';
import { ReviewPage, Split, Row, Next } from '../technical/ReviewLayout';
import { NoteRow } from '../technical/ReviewNote';
import { noteReturn, reviewsFor } from '../technical/reviews';

import { Assign, Blocked, ErrorNotice } from './Controls';
import { Section, ScopeRow, RiskRow } from './Rows';
import ServiceChange from './ServiceChange';
import type { Props, Work } from './useDelivery';

export default function Services({ w }: Props) {
  const { links: l, data: d, params } = w;
  const mode = params.get('mode');
  const item = params.get('item');
  if (w.unavailable('services')) return <Blocked w={w} />;
  if (mode === 'browse') return <Browse w={w} />;
  if (mode === 'add' || mode === 'remove' || mode === 'include') return <ServiceChange w={w} />;
  if (item) return <Details key={item} w={w} />;
  return (
    <ReviewPage
      title="Services"
      back={w.workspace.name}
      parent={l.home}
      action={w.manage && <Next href={l.catalog}>Browse services</Next>}
    >
      <Split
        aside={
          <>
            <Row
              href={l.people}
              icon={<IconUsers />}
              title="People"
              hint="Team and responsibilities"
            />
            <Row
              href={l.findings}
              icon={<IconAlertCircle />}
              title="Findings"
              hint="Open issues and verified fixes"
            />
            <Row
              href={l.proof('steps')}
              icon={<IconFlag />}
              title="Milestones"
              hint="Work and proof of delivery"
            />
          </>
        }
      >
        {d.packageModuleList.length ? (
          d.packageModuleList.map(item => <ScopeRow key={item.id} w={w} item={item} />)
        ) : (
          <Typography>
            No services yet. Choose the first piece of work for {w.workspace.name}.
          </Typography>
        )}
      </Split>
    </ReviewPage>
  );
}
function Browse({ w }: Props) {
  const { links: l, params, data: d } = w;
  const [query, set] = useState(params.get('q') || '');
  const [category, choose] = useState(params.get('category') || '');
  const [page, setPage] = useState(params.get('pg') || '1');
  const selected = new Set(d.packageModuleList.map(m => m.serviceModule.id));
  const catalog = d.catalogModuleList.filter(m => available(m) && !selected.has(m.id));
  const groups = new Map(
    catalog.map(m => [m.category?.id || 'other', m.category?.name || 'Other'])
  );
  const matches = searchCatalog(catalog, query, category);
  const { items, index, count } = pages(matches, page);
  const queryFor = (pg: string) => ({ q: query, category, pg });
  return (
    <ReviewPage title="Browse services" back="Services" parent={l.services} sub={w.workspace.name}>
      {w.unavailable('catalog') ? (
        <Blocked w={w} />
      ) : (
        <>
          <Stack direction={{ xs: 'column', sm: 'row' }} gap={1.5}>
            <TextField
              fullWidth
              label="Find a service"
              value={query}
              onChange={e => {
                set(e.target.value);
                setPage('1');
              }}
            />
            <TextField
              select
              label="Category"
              sx={{ minWidth: { sm: 220 } }}
              value={category || 'all'}
              onChange={e => {
                choose(e.target.value === 'all' ? '' : e.target.value);
                setPage('1');
              }}
            >
              <MenuItem value="all">All categories</MenuItem>
              {[...groups].map(([key, label]) => (
                <MenuItem key={key} value={key}>
                  {label}
                </MenuItem>
              ))}
            </TextField>
          </Stack>
          <Box>
            {items.map(m => {
              const impact = d.serviceFindingImpactList.find(i => i.serviceModuleId === m.id);
              return (
                <Row
                  key={m.id}
                  icon={<IconBriefcase size={19} />}
                  href={w.links.page('services', {
                    mode: 'add',
                    item: m.id,
                    ...queryFor(String(index)),
                  })}
                  title={m.name}
                  before={
                    !!impact?.findingsWillBeAddedCount && (
                      <Typography component="span" variant="body2" color="text.secondary">
                        {impact.findingsWillBeAddedCount} matching findings
                      </Typography>
                    )
                  }
                  hint={
                    <>
                      {outcome(m)}
                      <Box component="span" display="block" mt={0.5} color="text.primary">
                        {terms(m)}
                      </Box>
                    </>
                  }
                />
              );
            })}
            {!items.length && (
              <Typography>
                {catalog.length
                  ? 'No services match your search.'
                  : 'No more visible services to add.'}
              </Typography>
            )}
          </Box>
          {count > 1 && (
            <Stack direction="row" gap={2} alignItems="center" justifyContent="center">
              <Button disabled={index === 1} onClick={() => setPage(String(index - 1))}>
                Previous
              </Button>
              {index} / {count}
              <Button disabled={index === count} onClick={() => setPage(String(index + 1))}>
                Next
              </Button>
            </Stack>
          )}
        </>
      )}
    </ReviewPage>
  );
}
function Details({ w }: { w: Work }) {
  const { links: l, data: d } = w;
  const item = d.packageModuleList.find(m => m.id === w.params.get('item'));
  const assign = useMutation({
    mutationFn: (ownerUserId: string) =>
      putJson(w.path + '/services/' + item!.id + '/owner', {
        ownerUserId,
        note: 'Assigned from workspace services.',
      }),
    onSuccess: w.refresh,
  });
  if (!item)
    return (
      <ReviewPage parent={l.services} back="Services" title="Service unavailable">
        <Typography>It may have been removed from this workspace.</Typography>
      </ReviewPage>
    );
  const m = item.serviceModule;
  const risks = w.risks.filter(r => r.recommendedModule?.id === m.id);
  const notes = (w.notes ?? []).filter(n => n.tasks.some(t => t.link?.module === item.id));
  const source = notes.find(n => n.id === w.params.get('sourceNote'));
  const finding =
    source &&
    noteReturn(
      reviewsFor(w.product.id),
      source.id,
      new URLSearchParams(w.params.get('returnNote') || '')
    );
  if (w.params.get('lead') === '1')
    return (
      <ReviewPage
        title="Who will lead the fix?"
        sub={m.name + ' · ' + w.workspace.name}
        parent={finding || l.service(item.id)}
        back={finding ? 'Finding' : 'Service details'}
      >
        <Typography>
          This person coordinates the whole service. Separate owner checks stay with their owners.
        </Typography>
        {w.manage && !w.unavailable('people') ? (
          <Stack gap={1.25}>
            {d.participantList
              .filter(p => p.active)
              .map(p => (
                <Button
                  key={p.id}
                  variant={item.owner?.id === p.user.id ? 'outlined' : 'contained'}
                  sx={{ minHeight: 44, whiteSpace: 'normal', overflowWrap: 'anywhere' }}
                  disabled={assign.isPending || !!assign.error || item.owner?.id === p.user.id}
                  onClick={() => assign.mutate(p.user.id)}
                >
                  {item.owner?.id === p.user.id ? 'Current lead: ' : 'Choose '}
                  {p.user.id === w.viewer ? 'yourself' : p.user.email}
                </Button>
              ))}
            <ErrorNotice error={assign.error} />
            {assign.isSuccess && <Typography role="status">Service lead updated.</Typography>}
          </Stack>
        ) : (
          <Typography>
            Only an authorized coordinator can change the lead when participants are available.
          </Typography>
        )}
        <Row title="Workspace people" icon={<IconUsers />} href={l.people} />
        <Row title="View service" icon={<IconBriefcase />} href={l.service(item.id)} />
        {finding && (
          <Row title="Explore expert help" icon={<IconUsers />} href={finding + '&task=help'} />
        )}
      </ReviewPage>
    );
  const impact = d.serviceFindingImpactList.find(i => i.serviceModuleId === m.id);
  const more = impact?.findingsWillBeAddedCount || 0,
    removed = impact?.findingsExcludedFromWorkspaceCount || 0;
  return (
    <ReviewPage
      parent={finding || l.services}
      back={finding ? 'Finding' : 'Services'}
      title={m.name}
      sub={[formatLabel(item.status), item.required ? 'Required' : 'Optional', m.category?.name]
        .filter(Boolean)
        .join(' · ')}
    >
      <Split
        aside={
          <>
            <Typography variant="h4">Service lead</Typography>
            <Assign
              w={w}
              value={item.owner}
              busy={assign.isPending}
              change={id => assign.mutate(id)}
            />
            <ErrorNotice error={assign.error} />
            <Row icon={<IconUsers />} title="People" href={l.people} />
            <Row icon={<IconFlag />} title="Milestones" href={l.proof('steps')} />
            {w.manage && (
              <Button component={Link} color="error" href={l.service(item.id, 'remove')}>
                Remove service
              </Button>
            )}
          </>
        }
      >
        {outcome(m) && <Typography>{outcome(m)}</Typography>}
        <Estimate item={m} />
        {notes.length > 0 && (
          <Typography variant="body2" color="text.secondary">
            This estimate covers the full service, not a quote for one fix.
          </Typography>
        )}
        {item.rationale && <Typography color="text.secondary">{item.rationale}</Typography>}
        {(item.deliverables || m.expectedDeliverables) && (
          <Section title="What to expect">
            <Typography>{item.deliverables || m.expectedDeliverables}</Typography>
          </Section>
        )}
        {(item.acceptanceCriteria || m.acceptanceCriteria) && (
          <Typography>Acceptance: {item.acceptanceCriteria || m.acceptanceCriteria}</Typography>
        )}
        <Section title="Linked findings">
          {notes.map(n => (
            <NoteRow
              key={n.id}
              note={n}
              href={
                reviewsFor(w.product.id).note(n.id) +
                '&' +
                new URLSearchParams({ space: w.workspace.id, item: item.id })
              }
            />
          ))}
          {w.unavailable('findings') ? (
            <Typography>Findings unavailable.</Typography>
          ) : risks.length ? (
            risks.map(r => <RiskRow key={r.id} risk={r} href={l.finding(r.id, 'service')} />)
          ) : notes.length || w.unavailable('review notes') ? null : (
            <Typography>No findings linked yet.</Typography>
          )}
          {w.manage && !w.unavailable('service links', 'findings') && !!(more + removed) && (
            <Row
              icon={<IconAlertCircle />}
              title="Include findings"
              href={l.service(item.id, 'include')}
              hint={more + ' available · ' + removed + ' previously removed'}
            />
          )}
        </Section>
        {!w.unavailable('files') && (
          <details>
            <summary>Service proof</summary>
            {d.evidencePanel('SERVICE', item.id)}
          </details>
        )}
      </Split>
    </ReviewPage>
  );
}
