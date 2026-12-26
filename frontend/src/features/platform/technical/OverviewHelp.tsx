import { Avatar, Button, Stack, Typography } from '@mui/material';
import { IconCircleCheck, IconUsers } from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import useAuth from '@/hooks/useAuth';
import { postJson } from '../api';
import { paths } from '../delivery/model';
import type { Journey } from '../journey/journey';
import {
  date,
  findPath,
  initialBrief,
  price,
  status,
  type Match,
  type Need,
  type Work,
} from '../talent/model';
import type { ProductProfile } from '../types';
import { suggestedService } from './FixAssignment';
import { requestPath } from './improvement';
import { linked, type Note } from './reviewNotes';

export default function OverviewHelp({
  product,
  j,
  n,
  request,
  loading,
  error,
  href,
}: {
  product: ProductProfile;
  j: Journey;
  n: Note;
  request: Work | undefined;
  loading: boolean;
  error: boolean;
  href: string;
}) {
  const { user } = useAuth();
  const link = linked(n);
  const service = suggestedService(n, j.choices?.services ?? []);
  const need = initialBrief(product.id, product.techStack, service?.id, n);
  const compare = findPath(product.id, link?.service ?? service?.id, n.id);
  const preview = !!(
    user &&
    !request &&
    !loading &&
    !error &&
    service &&
    !n.tasks.length &&
    n.saved?.result === 'complete' &&
    j.flags.execution &&
    j.improvement?.candidates.includes(n.id) &&
    need.outcome &&
    need.proof
  );
  const match = useQuery({
    queryKey: ['talent', user?.id, 'overview', need],
    enabled: preview,
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: 'always',
    queryFn: () => postJson<Match[], Need>('/talent/match', need),
  });
  const best = preview && !match.isError && !match.isFetching ? match.data?.[0] : undefined;
  const active = request && (!n.tasks.length || request.workspace === link?.workspace);
  if (active || n.tasks.length) {
    return (
      <Stack gap={1} alignItems="flex-start">
        <Typography variant="h4" component="h3">
          {active ? status(request.state) : 'Delivery record'}
        </Typography>
        <Typography fontWeight={600}>
          {active ? request.name : link?.lead || (link ? 'No service lead assigned' : 'Your team')}
        </Typography>
        <Typography color="text.secondary">
          {active ? request.services.join(', ') : link?.serviceName}
        </Typography>
        {active && (
          <Typography>
            {request.total ? price(request.total, request.currency) + ' · ' : ''}Due {request.due}
          </Typography>
        )}
        {link && (
          <Button component={Link} href={paths(product.id, link.workspace).home} variant="outlined">
            {link.workspaceName}
          </Button>
        )}
        {active ? (
          <Button component={Link} href={requestPath(request)}>
            Open request
          </Button>
        ) : (
          !link?.lead && (
            <Button component={Link} href={compare}>
              Find an expert or team
            </Button>
          )
        )}
      </Stack>
    );
  }
  return (
    <Stack gap={1.25} alignItems="flex-start">
      <Typography variant="h4" component="h3">
        Who can help?
      </Typography>
      {best ? (
        <>
          <Stack direction="row" gap={1.25} alignItems="center">
            <Avatar
              sx={{ bgcolor: 'action.hover', color: 'text.primary', fontWeight: 700, fontSize: 16 }}
            >
              {best.team ? (
                <IconUsers />
              ) : (
                best.name
                  .split(/\s+/)
                  .slice(0, 2)
                  .map(s => s[0])
                  .join('')
              )}
            </Avatar>
            <Stack>
              <Typography variant="h5">{best.name}</Typography>
              <Stack direction="row" gap={0.5} alignItems="center" color="success.dark">
                <IconCircleCheck size={16} />
                <Typography variant="body2" fontWeight={600} color="inherit">
                  {best.team ? 'Vetted team' : 'Vetted expert'}
                </Typography>
              </Stack>
            </Stack>
          </Stack>
          <Typography color="text.secondary">
            {best.team ? 'Led by ' + best.lead + ' · ' : ''}
            {best.skills}
          </Typography>
          <Typography>
            {service?.name} · {best.remaining === 1 ? '1 opening' : best.remaining + ' openings'}
          </Typography>
          <Typography fontWeight={600}>
            {best.fee !== null ? 'From ' : ''}
            {price(best.fee, best.currency)} ·{' '}
            {best.starts <= date() ? 'Available now' : 'From ' + best.starts}
          </Typography>
          {!!best.gaps.length && (
            <Typography variant="body2" color="warning.dark">
              {best.gaps.join('. ')}
            </Typography>
          )}
        </>
      ) : (
        <Typography color="text.secondary" role="status">
          {error
            ? 'Request history unavailable.'
            : loading || (preview && match.isFetching)
              ? 'Checking availability…'
              : preview && match.isError
                ? 'Expert availability could not be checked.'
                : preview
                  ? 'No vetted match for this brief yet.'
                  : service?.name || 'Choose the service you need for this finding.'}
        </Typography>
      )}
      <Stack direction="row" gap={1} flexWrap="wrap">
        {error ? (
          <Button component={Link} href="/experts?view=requests">
            View requests
          </Button>
        ) : (
          <Button
            variant="outlined"
            component={Link}
            href={compare}
            startIcon={<IconUsers size={17} />}
          >
            {best ? 'Compare help' : 'Edit brief'}
          </Button>
        )}
        <Button
          component={Link}
          href={href + (n.source && j.flags.execution ? '&task=assign' : '&task=fix')}
        >
          Use my team
        </Button>
      </Stack>
    </Stack>
  );
}
