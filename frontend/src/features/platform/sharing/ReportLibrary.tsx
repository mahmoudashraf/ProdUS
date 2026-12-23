import { Alert, Box, Button, Typography } from '@mui/material';
import { IconCheck, IconFileText, IconFolder, IconHistory } from '@tabler/icons-react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';

import { demoCapabilities } from '@/config/demoCapabilities';

import { postJson } from '../api';
import { ReviewPage, Row } from '../technical/ReviewLayout';
import type { LaunchReadinessReport, ProjectWorkspace } from '../types';

import { coverage, dateText, matches, type Route } from './model';

export function ReportPicker({
  r,
  spaces,
  loading,
  retry,
}: {
  r: Route;
  spaces: ProjectWorkspace[];
  loading: boolean;
  retry: (() => void) | undefined;
}) {
  return (
    <ReviewPage
      title="Choose a report"
      sub={r.space?.packageInstance?.productProfile?.name || r.name}
      parent={r.viaReport ? r.to('report') : r.to()}
      back={r.viaReport ? r.report : 'Sharing and reports'}
    >
      <Box>
        <Row
          title="Product report"
          icon={<IconFileText />}
          hint="Latest saved report for the whole product"
          href={r.home + '&view=report'}
        />
        {spaces.map(w => (
          <Row
            key={w.id}
            title={w.name}
            hint="Workspace report"
            icon={<IconFolder />}
            href={r.home + '&view=report&space=' + encodeURIComponent(w.id)}
          />
        ))}
        {loading && <Typography>Loading workspaces…</Typography>}
        {retry && (
          <Alert severity="warning" action={<Button onClick={retry}>Retry</Button>}>
            Workspaces unavailable
          </Alert>
        )}
      </Box>
      {!demoCapabilities.publicLinks ? null : (
        <Row icon={<IconHistory />} title="Saved snapshots" hint={r.name} href={r.to('history')} />
      )}
    </ReviewPage>
  );
}
export function History({ r, items }: { r: Route; items: LaunchReadinessReport[] }) {
  return (
    <ReviewPage
      title="Saved snapshots"
      parent={r.to('reports')}
      back="Choose a report"
      sub={r.name}
    >
      {items.length ? (
        <Box>
          {items.map((item, i) => (
            <Row
              key={item.id}
              title={dateText(item.createdAt) + ' · v' + item.reportVersion}
              icon={i ? <IconHistory /> : <IconCheck />}
              hint={
                (i ? 'Earlier snapshot' : 'Latest report') +
                ' · ' +
                (coverage(item) === undefined
                  ? 'Check coverage not recorded'
                  : coverage(item)
                    ? item.statusLabel
                    : 'Checks incomplete')
              }
              href={r.to('report', { snapshot: item.id, shareFrom: 'history' })}
            />
          ))}
        </Box>
      ) : (
        <Typography>No saved reports yet.</Typography>
      )}
    </ReviewPage>
  );
}
export function Generate({ r, productId }: { r: Route; productId: string }) {
  const router = useRouter(),
    client = useQueryClient();
  const save = useMutation({
    mutationFn: async () => {
      const result = await postJson<LaunchReadinessReport, Record<string, never>>(r.reportBase, {});
      if (!matches(result, productId, r.spaceId)) throw Error();
      return result;
    },
    onSuccess: async report => {
      client.setQueryData(
        r.spaceId
          ? ['productization-engine', 'workspace-launch-readiness-report', r.spaceId]
          : ['productization-engine', productId, 'launch-readiness-report'],
        report
      );
      await client.invalidateQueries({ queryKey: ['share-history', productId, r.spaceId] });
      router.replace(
        r.to('report', { snapshot: '', shareFrom: r.from === 'history' ? '' : r.from || '' })
      );
    },
  });
  const parent = r.viaReport ? r.to('report') : r.to();
  return (
    <ReviewPage
      parent={parent}
      back={r.viaReport ? r.report : 'Sharing and reports'}
      title="Save a new report"
      sub={r.name}
    >
      <Typography>
        Save the latest available results as a dated snapshot. No checks will run and no link will
        be created. Existing snapshots stay unchanged.
      </Typography>
      {r.space ? (
        <Typography>This report covers {r.name} only.</Typography>
      ) : (
        <Typography>
          Existing live links that include launch status or evidence may show the updated results.
        </Typography>
      )}
      {save.isError && (
        <Alert severity="error">
          The report could not be saved. Check the latest report before trying again.
        </Alert>
      )}
      <Button
        disabled={save.isPending}
        onClick={() => save.mutate()}
        variant="contained"
        sx={{ alignSelf: 'flex-start' }}
      >
        {save.isPending ? 'Saving…' : 'Save snapshot'}
      </Button>
    </ReviewPage>
  );
}
