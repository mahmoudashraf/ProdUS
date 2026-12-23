'use client';
import { Button, Stack } from '@mui/material';
import { IconBriefcase, IconClipboardCheck } from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';

import useAuth from '@/hooks/useAuth';

import { getJson } from '../platform/api';
import { formatLabel } from '../platform/PlatformComponents';

import { Empty, Row, State, root } from './NetworkUI';

type Item = {
  workspace: string;
  name: string;
  id: string;
  title: string;
  status: string;
  kind: 'service' | 'finding';
};

export default function AssignmentList({ preview }: { preview: boolean }) {
  const { user } = useAuth();
  const [page, setPage] = useState(0);
  const result = useQuery({
    queryKey: ['network', 'open-assignments', user?.id, page],
    enabled: !!user,
    queryFn: () =>
      getJson<{ items: Item[]; more: boolean }>('/expert-network/assignments?page=' + page),
    retry: false,
    gcTime: 0,
  });
  return (
    <State query={result} label="your assignments">
      {result.data?.items.slice(0, preview ? 3 : 12).map(item => (
        <Row
          key={[item.workspace, item.kind, item.id].join(':')}
          title={item.title}
          hint={item.name + ' · ' + formatLabel(item.status)}
          icon={item.kind === 'service' ? <IconBriefcase /> : <IconClipboardCheck />}
          href={
            root +
            '/work?' +
            new URLSearchParams({ workspace: item.workspace, [item.kind]: item.id })
          }
        />
      ))}
      {!result.data?.items.length && (
        <Empty>{page ? 'No more assignments.' : 'No open assignments.'}</Empty>
      )}
      {!preview && (page > 0 || result.data?.more) && (
        <Stack direction="row" justifyContent="space-between">
          <Button disabled={!page} onClick={() => setPage(page - 1)}>
            Previous
          </Button>
          <Button disabled={!result.data?.more} onClick={() => setPage(page + 1)}>
            Next
          </Button>
        </Stack>
      )}
    </State>
  );
}
