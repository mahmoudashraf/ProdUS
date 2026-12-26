import {
  Alert,
  Box,
  Button,
  LinearProgress,
  MenuItem,
  Pagination,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import { IconAlertCircle, IconCircleCheck, IconCircleDot, IconUpload } from '@tabler/icons-react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useRef } from 'react';

import { paths } from '../delivery/model';
import type { ProductScannerSummary, ScannerRiskThread as Risk, ProjectWorkspace } from '../types';

import { ReviewPage, Row } from './ReviewLayout';
import { NoteRow, ReviewNote } from './ReviewNote';
import { matchesNote } from './reviewNotes';
import {
  blocker,
  filters,
  fixed,
  open,
  statuses,
  noteReturn,
  type Filter,
  type ReviewLinks,
} from './reviews';
import { useReviewNotes } from './useReviewNotes';

export function FindingStatus({ risk }: { risk: Risk }) {
  return (
    <Typography
      variant="body2"
      fontWeight={600}
      component="span"
      color={fixed(risk) ? 'success.dark' : blocker(risk) ? 'error.dark' : 'text.secondary'}
    >
      {open(risk) ? (blocker(risk) ? 'Blocker' : 'Improvement') + ' · ' : ''}
      {statuses[risk.currentState]}
    </Typography>
  );
}
export function FindingRow({
  risk,
  href,
  spaces,
  imported = false,
  compact = false,
}: {
  risk: Risk;
  href: string;
  spaces: ProjectWorkspace[];
  imported?: boolean;
  compact?: boolean;
}) {
  const workspace = spaces.find(w => w.id === risk.workspaceId);
  const service = risk.recommendedModule?.name;
  const component = risk.affectedComponent;
  const source = [
    imported ? 'Imported report' : 'Scanner',
    risk.sourceTool,
    component && !risk.title.includes(component) ? component : null,
  ]
    .filter(Boolean)
    .join(' · ');
  const scope = risk.workspaceId
    ? [service || 'Service not recorded', workspace?.name || 'Workspace unavailable'].join(' · ')
    : service && open(risk)
      ? (risk.serviceMappingChangedAt ? 'Selected: ' : 'Suggested: ') + service
      : open(risk)
        ? 'No service selected'
        : '';
  return (
    <Row
      href={href}
      title={risk.title}
      before={<FindingStatus risk={risk} />}
      icon={
        fixed(risk) ? (
          <IconCircleCheck size={19} />
        ) : blocker(risk) ? (
          <IconAlertCircle size={19} />
        ) : (
          <IconCircleDot size={19} />
        )
      }
      hint={
        <>
          {!compact && source && (
            <Box component="span" display="block" sx={{ overflowWrap: 'anywhere' }}>
              {source}
            </Box>
          )}
          {scope || (compact ? source : null)}
        </>
      }
    />
  );
}
export function riskGroups(risks: Risk[]) {
  const groups = new Map<string, Risk[]>();
  for (const r of risks) {
    const key =
      r.sourceTool && r.sourceRuleId && !blocker(r)
        ? JSON.stringify([
            r.productProfileId,
            r.sourceTool,
            r.sourceRuleId,
            r.currentState,
            r.severity,
            r.workspaceId,
            r.recommendedModule?.id,
          ])
        : r.id;
    const group = groups.get(key) ?? [];
    group.push(r);
    groups.set(key, group);
  }
  return Array.from(groups.values());
}
export default function Findings({
  summary,
  risks,
  spaces,
  links,
  show,
  page,
  unavailable,
}: {
  summary: ProductScannerSummary;
  risks: Risk[];
  spaces: ProjectWorkspace[];
  links: ReviewLinks;
  show: Filter;
  page: number;
  unavailable: boolean;
}) {
  const router = useRouter();
  const params = useSearchParams();
  const product = summary.product.id;
  const importedRuns = new Set(summary.recentRuns.filter(run => run.triggerType === 'EXTERNAL_IMPORT').map(run => run.id));
  const imported = (r: Risk) => !!r.lastSeenScanRunId && importedRuns.has(r.lastSeenScanRunId);
  const { j, notes, loading, error, partial, reload } = useReviewNotes(
    product,
    !!summary.ownerReviewEnabled
  );
  const note = params?.get('note');
  const origin = params?.get('origin');
  const space = params?.get('space');
  const focus = params?.get('expand');
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!focus || loading || note || !list.current) return;
    for (const row of list.current.querySelectorAll('a')) {
      const url = new URL(row.href);
      if ((url.searchParams.get('note') || url.searchParams.get('finding')) === focus) {
        row.focus({ preventScroll: true });
        row.scrollIntoView?.({ block: 'nearest' });
        break;
      }
    }
  }, [focus, loading, note, product, page, show, unavailable]);
  if (note) {
    const n = notes.find(row => row.id === note);
    const tasks = space ? n?.tasks.filter(t => t.link?.workspace === space) : undefined;
    const ws = space && tasks?.length ? paths(product, space) : undefined;
    const scope = params?.get('scope') || '';
    const item = params?.get('item'),
      milestone = params?.get('milestone');
    const href = noteReturn(links, note, params!);
    const [parent, back]: [string, string] = ws
      ? item && tasks?.some(t => t.link?.module === item)
        ? [ws.service(item), 'Service details']
        : milestone && tasks?.some(t => t.task.receipt?.milestones?.includes(milestone))
          ? [ws.milestone(milestone), 'Milestone details']
          : origin === 'workspace'
            ? [ws.home, 'Workspace']
            : [ws.proof('findings', { show, page: String(page), scope }), 'Workspace findings']
      : origin === 'plan'
        ? [links.plan, 'Action plan']
      : origin === 'home'
        ? [links.home, 'Technical reviews']
        : origin === 'product'
          ? [links.product, 'Product details']
          : [links.list(show, page) + '&expand=' + encodeURIComponent(note), 'Findings'];
    if (!n || !j)
      return (
        <ReviewPage parent={parent} back={back} title="Finding">
          {loading ? (
            <LinearProgress />
          ) : (
            <Alert
              severity="warning"
              action={<Button onClick={() => void reload()}>Reload</Button>}
            >
              This review finding is unavailable. Check the saved report or your access.
            </Alert>
          )}
        </ReviewPage>
      );
    return (
      <ReviewNote
        key={note}
        n={n}
        j={j}
        links={links}
        href={href}
        parent={parent}
        back={back}
        fix={params?.get('task') === 'fix' || params?.get('task') === 'help'}
        assign={params?.get('task')==='assign'}
      />
    );
  }
  const rows = unavailable ? [] : risks.filter(filters[show]);
  const selected = notes.filter(n => matchesNote(n, show));
  const entries = [
    ...rows.filter(blocker).map(r => [r]),
    ...selected,
    ...riskGroups(rows.filter(r => !blocker(r))),
  ];
  const pages = Math.max(1, Math.ceil(entries.length / 10)),
    current = Math.min(page, pages);
  return (
    <ReviewPage
      parent={origin==='plan'?links.plan:links.home}
      back={origin==='plan'?'Action plan':'Technical reviews'}
      title={show === 'Security' ? 'Security findings' : 'Findings'}
      action={show === 'Security' && (
        <Button variant="contained" component={Link} href={links.importReport} startIcon={<IconUpload size={18} />}>
          Import report
        </Button>
      )}
      sub={show === 'Security' ? 'Saved results across this product' : 'Latest status across reviews'}
    >
      <Stack
        direction="row"
        gap={1.5}
        alignItems="center"
        justifyContent="space-between"
        flexWrap="wrap"
      >
        <TextField
          select
          label="Show"
          size="small"
          value={show}
          sx={{ minWidth: 182, maxWidth: '100%' }}
          onChange={event =>
            router.replace(links.list(event.target.value as Filter), { scroll: false })
          }
        >
          {Object.keys(filters).map(key => (
            <MenuItem key={key} value={key}>
              {key}
            </MenuItem>
          ))}
        </TextField>
        {!unavailable && (
          <Typography color="text.secondary" variant="body2">
            {rows.length + selected.length} of {risks.length + notes.length} findings
          </Typography>
        )}
      </Stack>
      {loading && <LinearProgress aria-label="Checking saved reviews" />}
      {error && (
        <Alert severity="warning" action={<Button onClick={() => void reload()}>Retry</Button>}>
          Saved findings unavailable. Scanner results are separate.
        </Alert>
      )}
      {partial && (
        <Alert severity="info" action={<Button onClick={() => void reload()}>Retry</Button>}>
          Some review details are unavailable. Saved work is still listed.
        </Alert>
      )}
      {entries.length ? (
        <Box ref={list}>
          {entries.slice((current - 1) * 10, current * 10).map(entry => {
            if (!Array.isArray(entry))
              return (
                <NoteRow key={entry.id} note={entry} href={links.note(entry.id, show, current)} />
              );
            const items = entry.map(r => (
              <FindingRow
                key={r.id}
                risk={r}
                imported={imported(r)}
                href={links.finding(r.id, show, current)}
                spaces={spaces}
              />
            ));
            const first = entry[0]!;
            return entry.length === 1 ? (
              items
            ) : (
              <Box
                key={first.id}
                component="details"
                open={entry.some(r => r.id === focus)}
                sx={{ borderTop: 1, borderColor: 'divider', py: 1 }}
              >
                <summary>
                  {first.sourceRuleId === 'large-source-file-v1'
                    ? 'Scanner · Large source files'
                    : (entry.every(imported) ? 'Imported report · ' : '') + first.sourceTool + ' · ' + first.sourceRuleId}{' '}
                  ({entry.length})
                </summary>
                <Typography variant="body2" color="text.secondary">
                  {statuses[first.currentState]} · {first.title}
                </Typography>
                {items}
              </Box>
            );
          })}
        </Box>
      ) : loading || unavailable || error ? null : show === 'Security' ? (
        <Stack gap={1} alignItems="start">
          <Typography>No classified security findings on file. This does not confirm that the product is secure.</Typography>
        </Stack>
      ) : (
        <Typography>
          {risks.length || notes.length
            ? 'No findings match this filter.'
            : 'No tracked findings yet. Check the saved reports for coverage and individual results.'}
        </Typography>
      )}
      {pages > 1 && (
        <Pagination
          size="small"
          siblingCount={0}
          count={pages}
          page={current}
          onChange={(_, n) => router.push(links.list(show, n))}
        />
      )}
      <Stack direction="row" flexWrap="wrap" gap={1}>
        <Button component={Link} href={links.groups}>
          Individual results
        </Button>
        <Button component={Link} href={links.evidence}>
          Saved evidence
        </Button>
        <Button component={Link} href={links.history}>
          Review history
        </Button>
        <Button component={Link} href={links.mapping}>
          Service mapping
        </Button>
      </Stack>
    </ReviewPage>
  );
}
