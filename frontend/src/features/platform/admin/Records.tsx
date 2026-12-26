'use client';
import { Box, Button, Stack, TextField, MenuItem, Typography } from '@mui/material';
import { IconChevronLeft, IconChevronRight } from '@tabler/icons-react';
import { usePathname, useSearchParams, useRouter } from 'next/navigation';
import { useEffect, useState, type ReactNode } from 'react';

import { Row, Section } from './UI';

export function adminLink(path: string, values: Record<string, string>) {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(values)) {
    if (value) search.set(key, value);
  }
  return search.size ? path + '?' + search : path;
}

export function useAdminPath() {
  const params = useSearchParams();
  const path = usePathname() || '/dashboard';
  const router = useRouter();
  const get = (key: string) => params?.get(key) || '';
  const href = (changes: Record<string, string | number> = {}) => {
    const q = new URLSearchParams(params?.toString());
    Object.entries(changes).forEach(([k, v]) => (v ? q.set(k, String(v)) : q.delete(k)));
    return path + (q.size ? '?' + q : '');
  };
  const view = get('view'),
    id = get('record');
  const detail = (record: string) => href({ record });
  const list = href({ record: '', task: '' });
  const replace = (changes: Record<string, string | number>) =>
    router.replace(href(changes), { scroll: false });
  const fromIssues = get('from') === 'issues';
  const overview = fromIssues
    ? adminLink('/dashboard', { view: 'issues', page: get('queuePage'), filter: get('area') })
    : '/dashboard';
  return {
    overview,
    overviewLabel: fromIssues ? 'All issues' : 'Overview',
    get,
    href,
    detail,
    list,
    view,
    id,
    replace,
    router,
    path,
    fromOverview: get('from') === 'overview' || fromIssues,
  };
}
export type Entry = {
  id: string;
  title: string;
  sub?: string | undefined;
  icon: ReactNode;
  meta?: string | undefined;
  status?: string | undefined;
  group?: string | undefined;
  href: string;
  search?: string | undefined;
};
export function Records({
  title,
  rows,
  empty = 'No records yet.',
  size = 7,
  searchable = false,
  filterLabel = 'Status',
}: {
  title: string;
  rows: Entry[];
  empty?: string;
  size?: number;
  searchable?: boolean;
  filterLabel?: string;
}) {
  const { get, replace } = useAdminPath();
  const filter = get('filter'),
    term = get('q');
  const [input, setInput] = useState(term);
  useEffect(() => setInput(term), [term]);
  const options = Array.from(
    new Set([...rows.map(r => r.group || r.status), filter].filter((v): v is string => !!v))
  );
  const matches = rows.filter(
    r =>
      (!filter || (r.group || r.status) === filter) &&
      (!term ||
        [r.title, r.sub, r.search, r.meta].join(' ').toLowerCase().includes(term.toLowerCase()))
  );
  const total = matches.length;
  const page = Math.min(
    Math.max(1, Number.parseInt(get('page'), 10) || 1),
    Math.ceil(total / size) || 1
  );
  const start = (page - 1) * size;
  return (
    <Section
      title={title}
      action={
        options.length > 1 || filter ? (
          <TextField
            select
            size="small"
            label={filterLabel}
            sx={{ minWidth: 138, maxWidth: '100%' }}
            value={filter || 'all'}
            onChange={e =>
              replace({ filter: e.target.value === 'all' ? '' : e.target.value, page: '' })
            }
          >
            <MenuItem value="all">All</MenuItem>
            {options.map(o => (
              <MenuItem key={o} value={o}>
                {o}
              </MenuItem>
            ))}
          </TextField>
        ) : null
      }
    >
      {searchable && (
        <Stack
          component="form"
          direction="row"
          gap={1}
          sx={{
            mb: 2,
            flexWrap: 'wrap',
            '& .MuiTextField-root': { flex: '1 1 170px', minWidth: 0 },
          }}
          onSubmit={e => {
            e.preventDefault();
            replace({ q: input.trim(), page: '' });
          }}
        >
          <TextField
            size="small"
            fullWidth
            value={input}
            onChange={e => setInput(e.target.value)}
            label={'Search ' + title.toLowerCase()}
          />
          <Button type="submit" variant="outlined">
            Search
          </Button>
          {term && (
            <Button
              onClick={() => {
                setInput('');
                replace({ q: '', page: '' });
              }}
            >
              Clear
            </Button>
          )}
        </Stack>
      )}
      <Box sx={{ borderTop: 1, borderColor: 'divider' }}>
        {matches.slice(start, start + size).map(r => (
          <Row
            key={r.id}
            title={r.title}
            sub={r.sub}
            icon={r.icon}
            status={r.status}
            meta={r.meta}
            href={r.href}
          />
        ))}
      </Box>
      {!total && (
        <Typography role="status" color="text.secondary" sx={{ py: 2 }}>
          {filter || term ? 'No matching records.' : empty}
        </Typography>
      )}
      {total > size && (
        <Stack
          direction="row"
          alignItems="center"
          justifyContent="space-between"
          flexWrap="wrap"
          sx={{ mt: 2 }}
        >
          <Button
            startIcon={<IconChevronLeft size={16} />}
            disabled={page === 1}
            onClick={() => replace({ page: page - 1 })}
          >
            Previous
          </Button>
          <Typography aria-live="polite" variant="body2">
            {start + 1}–{Math.min(start + size, total)} of {total}
          </Typography>
          <Button
            endIcon={<IconChevronRight size={16} />}
            disabled={start + size >= total}
            onClick={() => replace({ page: page + 1 })}
          >
            Next
          </Button>
        </Stack>
      )}
    </Section>
  );
}
