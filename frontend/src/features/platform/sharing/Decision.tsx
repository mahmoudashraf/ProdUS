import { Alert, Button, Typography } from '@mui/material';
import { IconDownload, IconFileText } from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';

import useAuth from '@/hooks/useAuth';

import { getJson } from '../api';
import { apiFor, pathFor, title, type Journey, type Flags } from '../journey/journey';
import { inScope, reportText } from '../journey/Outcomes';
import { ReviewPage, Row } from '../technical/ReviewLayout';

import { dateText, type Route } from './model';

export default function Decision({
  product,
  r,
  full = false,
}: {
  product: string;
  r: Route;
  full?: boolean;
}) {
  const { user } = useAuth();
  const flags = useQuery({
    queryKey: ['journey-capabilities', user?.id],
    queryFn: () => getJson<Flags>('/journeys/capabilities'),
    retry: false,
    staleTime: 60000,
  });
  const query = useQuery({
    queryKey: ['journey', user?.id, product],
    queryFn: () => getJson<Journey>(apiFor(product)),
    enabled: !!flags.data?.enabled && user?.role === 'PRODUCT_OWNER',
    gcTime: 0,
    retry: false,
  });
  const j = query.data;
  const failed = query.isError || flags.isError;
  const waiting = flags.isLoading || query.isLoading;
  const report =
    !failed && j?.product === product && j.flags?.enabled && inScope(j, 'decision')
      ? reportText(j)
      : '';
  const label =
    report && j?.safeSummary
      ? title(j.safeSummary.outcome) + ' · ' + dateText(new Date(j.safeSummary.asOf).toISOString())
      : 'No decision saved yet';
  if (user?.role !== 'PRODUCT_OWNER' || (!waiting && !failed && !flags.data?.enabled))
    return full ? (
      <ReviewPage title="Decision summary" parent={r.to()} back="Sharing and reports">
        <Typography>Decision summaries are not available for this account.</Typography>
      </ReviewPage>
    ) : null;
  const status = failed ? (
    <Alert
      severity="warning"
      action={
        <Button onClick={() => void (flags.isError ? flags.refetch() : query.refetch())}>
          Retry
        </Button>
      }
    >
      Decision unavailable
    </Alert>
  ) : waiting ? (
    <Typography>Loading decision…</Typography>
  ) : null;
  if (!full)
    return (
      status || (
        <Row
          title="Decision summary"
          hint={label}
          href={r.to('decision')}
          icon={<IconFileText />}
        />
      )
    );
  return (
    <ReviewPage title="Decision summary" parent={r.to()} back="Sharing and reports">
      {status || (
        <>
          <Typography variant="h3">{label}</Typography>
          {report && (
            <>
              <Typography>
                The download contains the decision and date, without private notes. A decision isn’t
                a verified release.
              </Typography>
              <Button
                component="a"
                variant="contained"
                sx={{ alignSelf: 'flex-start' }}
                startIcon={<IconDownload size={18} />}
                download="decision-summary.txt"
                href={'data:text/plain;charset=utf-8,' + encodeURIComponent(report)}
              >
                Download summary
              </Button>
              <Button
                component={Link}
                href={pathFor(product) + '?step=history'}
                sx={{ alignSelf: 'flex-start' }}
              >
                Private history
              </Button>
            </>
          )}
          <Button component={Link} href={pathFor(product) + '?step=' + (report ? 'summary' : 'decision')} sx={{ alignSelf: 'flex-start' }}>
            {report ? 'Review my decision' : 'Record your decision'}
          </Button>
        </>
      )}
    </ReviewPage>
  );
}
