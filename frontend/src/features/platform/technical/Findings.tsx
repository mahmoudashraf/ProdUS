import Link from 'next/link';
import { Box, Button, MenuItem, Pagination, Stack, TextField, Typography } from '@mui/material';
import { IconAlertCircle, IconCircleCheck, IconCircleDot } from '@tabler/icons-react';
import { useRouter } from 'next/navigation';
import { ReviewPage, Row } from './ReviewLayout';
import { blocker, filters, fixed, open, statuses, type Filter, type ReviewLinks } from './reviews';
import type { ScannerRiskThread as Risk, ProjectWorkspace } from '../types';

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
  compact = false,
}: {
  risk: Risk;
  href: string;
  spaces: ProjectWorkspace[];
  compact?: boolean;
}) {
  const workspace = spaces.find(w => w.id === risk.workspaceId);
  const service = risk.recommendedModule?.name;
  const component = risk.affectedComponent;
  const source = [risk.sourceTool, component && !risk.title.includes(component) ? component : null]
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
export default function Findings({
  risks,
  spaces,
  links,
  show,
  page,
  unavailable,
}: {
  risks: Risk[];
  spaces: ProjectWorkspace[];
  links: ReviewLinks;
  show: Filter;
  page: number;
  unavailable: boolean;
}) {
  const router = useRouter();
  const rows = risks.filter(filters[show]);
  const pages = Math.max(1, Math.ceil(rows.length / 10)),
    current = Math.min(page, pages);
  return (
    <ReviewPage
      parent={links.home}
      back="Technical reviews"
      title="Findings"
      sub="Latest status across reviews"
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
            {rows.length} of {risks.length} findings
          </Typography>
        )}
      </Stack>
      {unavailable ? null : rows.length ? (
        <Box>
          {rows.slice((current - 1) * 10, current * 10).map(r => (
            <FindingRow
              key={r.id}
              risk={r}
              href={links.finding(r.id, show, current)}
              spaces={spaces}
            />
          ))}
        </Box>
      ) : (
        <Typography>
          {risks.length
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
