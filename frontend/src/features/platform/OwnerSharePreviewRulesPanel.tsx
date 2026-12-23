import { Alert, Button, Stack, Typography } from '@mui/material';
import { IconLink } from '@tabler/icons-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { useId } from 'react';

import { postJson } from './api';
import type { Preview, Route } from './sharing/model';
import Reader from './sharing/Reader';
import { ReviewPage } from './technical/ReviewLayout';
import type { ProductShareLinkRequest, ProductShareLink } from './types';

export default function OwnerSharePreviewRulesPanel({
  r,
  payload,
  queryKey,
  clear,
}: {
  r: Route;
  payload: ProductShareLinkRequest;
  queryKey: readonly unknown[];
  clear: (id: string) => void;
}) {
  const router = useRouter(),
    client = useQueryClient();
  const draftId = useId();
  const preview = useQuery({
    queryKey: [...queryKey, 'draft', draftId],
    queryFn: () => postJson<Preview, ProductShareLinkRequest>(r.path + '/preview', payload),
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    gcTime: 0,
  });
  const save = useMutation({
    mutationFn: (version: string) =>
      postJson<ProductShareLink, ProductShareLinkRequest>(r.path + '/snapshots', {
        ...payload,
        previewVersion: version,
      }),
    onSuccess: link => {
      client.setQueryData<ProductShareLink[]>(queryKey, links => [
        link,
        ...(links || []).filter(x => x.id !== link.id),
      ]);
      void client.invalidateQueries({ queryKey, exact: true });
      router.replace(r.to('ready', { linkId: link.id }));
      clear(link.id);
    },
  });
  const inside = payload.audience === 'INTERNAL_ONLY';
  const { data } = preview;
  const valid =
    data?.version &&
    data.page?.frozen &&
    data.page.productId === r.productId &&
    data.page.audience === payload.audience &&
    data.page.source?.id === payload.reportId &&
    data.page.visibleSections.length === payload.visibleSections?.length &&
    data.page.visibleSections.every(s => payload.visibleSections?.includes(s));
  return (
    <ReviewPage
      parent={r.to('create')}
      back="Sharing options"
      title={inside ? 'Review internal record' : 'Recipient preview'}
      sub={
        inside
          ? 'Owner only · No public link'
          : 'Anyone with this link can read it. This copy won’t change.'
      }
    >
      {preview.isFetching ? (
        <Typography>Preparing preview…</Typography>
      ) : preview.isError || !valid ? (
        <Alert
          severity="warning"
          action={<Button onClick={() => void preview.refetch()}>Retry</Button>}
        >
          Preview unavailable. Nothing has been shared.
        </Alert>
      ) : (
        <>
          {save.isError ? (
            <Alert
              severity="error"
              action={
                <Button
                  onClick={() => {
                    save.reset();
                    void preview.refetch();
                  }}
                >
                  Refresh preview
                </Button>
              }
            >
              Couldn’t confirm the save. Check your links or refresh the preview before trying
              again.
            </Alert>
          ) : (
            <Stack direction={{ xs: 'column', sm: 'row' }} alignItems={{ sm: 'center' }} gap={1.5}>
              <Button
                variant="contained"
                disabled={save.isPending || save.isSuccess}
                startIcon={<IconLink size={18} />}
                onClick={() => save.mutate(data.version)}
              >
                {save.isPending ? 'Saving…' : inside ? 'Save internal record' : 'Create link'}
              </Button>
              <Typography variant="body2" color="text.secondary">
                No one will be notified.
              </Typography>
            </Stack>
          )}
          <Reader data={data.page} preview />
        </>
      )}
    </ReviewPage>
  );
}
