'use client';
import { Stack, Button, TextField } from '@mui/material';
import { IconSearch } from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import { useSearchParams, useRouter } from 'next/navigation';

import { formatLabel } from '../platform/PlatformComponents';

import { networkApi } from './api';
import { Screen, Row, State, Empty, root } from './NetworkUI';
export function NetworkSearchPage() {
  const q = useSearchParams()?.get('q') || '';
  const router = useRouter();
  const query = useQuery({
    queryKey: ['network', 'search', q],
    queryFn: () => networkApi.search(q),
    retry: false,
  });
  const here = root + '/search?q=';
  return (
    <Screen title="Search the network">
      <Stack
        component="form"
        direction="row"
        gap={1}
        onSubmit={e => {
          e.preventDefault();
          router.push(
            here + encodeURIComponent(String(new FormData(e.currentTarget).get('q')).trim())
          );
        }}
      >
        <TextField
          fullWidth
          label="People, teams or discussions"
          name="q"
          key={q}
          defaultValue={q}
        />
        <Button variant="contained" type="submit">
          Search
        </Button>
      </Stack>
      <State query={query} label="search results">
        <div>
          {query.data?.results.map(item => {
            const url = new URL(item.href, 'https://produs.invalid');
            if (!url.pathname.startsWith(root + '/')) return null;
            if (item.resultType === 'FORMATION_POST' || item.resultType === 'CHANNEL_POST')
              url.searchParams.set('post', item.id);
            url.searchParams.set('returnTo', here + encodeURIComponent(q));
            return (
              <Row
                key={item.resultType + item.id}
                title={item.title}
                hint={[formatLabel(item.resultType), item.description, item.meta]
                  .filter(Boolean)
                  .join(' · ')}
                icon={<IconSearch />}
                href={url.pathname + url.search}
              />
            );
          })}
          {q && !query.data?.results.length && <Empty>No matching people, teams or posts.</Empty>}
        </div>
      </State>
    </Screen>
  );
}
