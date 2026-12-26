import { Box, Button, Divider, Stack, Typography } from '@mui/material';
import {
  IconClipboardCheck,
  IconExternalLink,
  IconFlag,
  IconLinkOff,
  IconLock,
  IconUsers,
  IconListCheck,
  IconBriefcase,
} from '@tabler/icons-react';
import type { ReactNode } from 'react';

import { formatLabel } from '../PlatformComponents';
import type { PublicProductShare, PublicShareSummary } from '../types';

import { dateText, safeUrl, reportDetail } from './model';

function Section({
  icon,
  title,
  children,
}: {
  icon: ReactNode;
  title: string;
  children: ReactNode;
}) {
  return (
    <Stack
      direction="row"
      gap={1.5}
      sx={{ '& svg': { flexShrink: 0, mt: 0.2, color: 'text.secondary' } }}
    >
      {icon}
      <Stack minWidth={0} spacing={0.75}>
        <Typography variant="h4" component="h2">
          {title}
        </Typography>
        {children}
      </Stack>
    </Stack>
  );
}
function Summary({ item, icon }: { item: PublicShareSummary; icon: ReactNode }) {
  return (
    <Section title={item.title} icon={icon}>
      <Typography>{item.summary}</Typography>
      {item.items.map(v => (
        <Typography key={v} color="text.secondary">
          {v}
        </Typography>
      ))}
    </Section>
  );
}
export function Paper({ children, inside = false }: { children: ReactNode; inside?: boolean }) {
  return (
    <Box
      sx={{
        bgcolor: 'background.paper',
        borderRadius: '8px',
        overflowWrap: 'anywhere',
        minWidth: 0,
      }}
    >
      <Stack
        direction="row"
        justifyContent="space-between"
        alignItems="center"
        spacing={1}
        px={{ xs: 2, md: 3 }}
        py={2}
        borderBottom={1}
        borderColor="divider"
      >
        <Typography fontWeight={800} fontSize={19}>
          Prod
          <Box component="span" color="primary.main">
            US
          </Box>
        </Typography>
        <Stack direction="row" alignItems="center" gap={0.75} color="text.secondary">
          <IconLock size={16} />
          <Typography variant="body2">{inside ? 'Internal only' : 'Read only'}</Typography>
        </Stack>
      </Stack>
      <Stack
        component="article"
        spacing={2.5}
        sx={{ maxWidth: 710, mx: 'auto', p: { xs: 2, md: 4 }, '& p': { lineHeight: 1.65 } }}
      >
        {children}
      </Stack>
    </Box>
  );
}
export function Unavailable({ retry }: { retry?: (() => void) | undefined }) {
  return (
    <Paper>
      <Stack alignItems="center" textAlign="center" spacing={2} py={5}>
        <IconLinkOff size={30} />
        <Typography component="h1" variant="h3">
          {retry ? 'We couldn’t load this report' : 'This link is unavailable'}
        </Typography>
        {retry ? (
          <Button onClick={retry} variant="outlined">
            Try again
          </Button>
        ) : (
          <Typography color="text.secondary">
            The link may have expired or been withdrawn. Ask the person who sent it for a new link.
          </Typography>
        )}
      </Stack>
    </Paper>
  );
}
export default function Reader({
  data,
  preview = false,
}: {
  data: PublicProductShare;
  preview?: boolean;
}) {
  const show = (section: PublicProductShare['visibleSections'][number]) =>
    data.visibleSections.includes(section);
  const { source, launchStatus: launch, viewerAction: action } = data;
  const inside = data.audience === 'INTERNAL_ONLY';
  const dated = source
    ? (source.workspaceName ? 'Workspace report' : 'Product report') +
      ' · ' +
      dateText(source.createdAt) +
      ' · v' +
      source.version
    : data.frozen
      ? 'Product introduction'
      : 'Live product summary';
  return (
    <Paper inside={inside}>
      <Stack gap={0.7}>
        <Typography variant="body2" color="text.secondary">
          {dated}
        </Typography>
        <Typography
          component={preview ? 'h2' : 'h1'}
          variant="h2"
          sx={{ fontSize: { xs: 24, md: 30 } }}
        >
          {data.productName}
        </Typography>
        <Typography color="text.secondary">{formatLabel(data.businessStage)}</Typography>
        {source?.historical && (
          <Typography color="warning.dark" fontWeight={600}>
            Earlier snapshot. This is not the latest report.
          </Typography>
        )}
        {data.summary && <Typography fontSize={16}>{data.summary}</Typography>}
        {source?.workspaceName && (
          <Typography variant="h4" pt={1}>
            Workspace: {source.workspaceName}
          </Typography>
        )}
      </Stack>
      {data.ownerNote && (
        <Box sx={{ borderLeft: 3, borderColor: 'primary.main', pl: 2 }}>
          <Typography fontWeight={600}>From the founder</Typography>
          <Typography whiteSpace="pre-wrap">{data.ownerNote}</Typography>
        </Box>
      )}
      <Stack spacing={2} divider={<Divider />}>
        {show('LAUNCH_STATUS') && launch && (
          <Section
            title={source?.workspaceName ? 'Workspace status' : 'Launch status'}
            icon={<IconFlag size={19} />}
          >
            <Typography fontWeight={600}>
              {launch.statusLabel}
              {launch.reportAvailable && Number.isFinite(launch.score)
                ? ' · Scan score ' + launch.score + '/100'
                : ''}
            </Typography>
            <Typography>
              {reportDetail(launch.statusLabel, launch.summary, launch.score)}
            </Typography>
            {source?.workspaceName && (
              <Typography variant="body2" color="text.secondary">
                This covers the workspace only, not the product launch.
              </Typography>
            )}
          </Section>
        )}
        {show('SELECTED_SERVICES') && (
          <Section
            title={data.frozen ? 'Services in the report' : 'Selected services'}
            icon={<IconBriefcase size={19} />}
          >
            {data.selectedServices.length ? (
              data.selectedServices.map(s => (
                <Box key={s.name}>
                  <Typography fontWeight={600}>{s.name}</Typography>
                  {s.outcome && <Typography>{s.outcome}</Typography>}
                  {s.category && <Typography variant="body2">{s.category}</Typography>}
                </Box>
              ))
            ) : (
              <Typography>No services recorded.</Typography>
            )}
          </Section>
        )}
        {show('TEAM_STATUS') && data.teamSummary && (
          <Summary icon={<IconUsers size={19} />} item={data.teamSummary} />
        )}
        {show('FINDINGS_SUMMARY') && data.findingsSummary && (
          <Summary icon={<IconListCheck size={19} />} item={data.findingsSummary} />
        )}
        {show('EVIDENCE_SUMMARY') && data.evidenceSummary && (
          <Summary icon={<IconClipboardCheck size={19} />} item={data.evidenceSummary} />
        )}
      </Stack>
      {!inside && action && safeUrl(action.url) && (
        <Stack spacing={0.5} alignItems="flex-start">
          <Button
            component="a"
            variant="outlined"
            {...(!preview ? { href: action.url } : {})}
            aria-disabled={preview}
            rel="noopener noreferrer"
            referrerPolicy="no-referrer"
            endIcon={<IconExternalLink size={16} />}
          >
            {action.label}
          </Button>
          <Typography variant="caption" color="text.secondary">
            {action.url}
          </Typography>
        </Stack>
      )}
      {!data.frozen && data.lockedSections?.length > 0 && (
        <Box component="details">
          <summary style={{ cursor: 'pointer' }}>What stays private</summary>
          {data.lockedSections.map(item => (
            <Typography key={item.section} variant="body2">
              {item.reason}
            </Typography>
          ))}
        </Box>
      )}
      <Divider />
      <Stack
        direction="row"
        flexWrap="wrap"
        gap={1}
        justifyContent="space-between"
        color="text.secondary"
      >
        <Typography variant="body2">
          {inside ? 'Owner record' : data.frozen ? 'Fixed copy' : 'Updates with the product'}
        </Typography>
        <Typography variant="body2">
          {data.expiresAt ? 'Expires ' + dateText(data.expiresAt) : 'No expiry'}
        </Typography>
      </Stack>
      {!data.frozen && !action && !inside && (
        <Button
          component="a"
          {...(!preview ? { href: '/login' } : {})}
          aria-disabled={preview}
          sx={{ alignSelf: 'flex-start' }}
        >
          Sign in to ProdUS
        </Button>
      )}
    </Paper>
  );
}
