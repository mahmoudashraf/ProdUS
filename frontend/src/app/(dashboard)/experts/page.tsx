'use client';

import { Button, LinearProgress, MenuItem, Stack, TextField } from '@mui/material';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import useAuth from '@/hooks/useAuth';
import { Find } from '@/features/platform/talent/Find';
import { Requests } from '@/features/platform/talent/Requests';
import { Apply } from '@/features/platform/talent/Apply';
import { Vetting } from '@/features/platform/talent/Vetting';
import { Teams } from '@/features/platform/talent/Teams';
import { Workspace } from '@/features/platform/talent/Workspace';
import { type Me, useTalent } from '@/features/platform/talent/model';
import { Trouble } from '@/features/platform/talent/Fields';
import { IconArrowUpRight } from '@tabler/icons-react';

const provider = {
  workspace: 'Workspace',
  opportunities: 'Opportunities',
  engagements: 'Engagements',
  apply: 'My profile',
  teams: 'Teams',
  rates: 'Rates',
  reputation: 'Reputation',
};
const path = (view: string) => '/experts?view=' + view;

export default function Experts() {
  const { user } = useAuth();
  const me = useTalent<Me>('me');
  const params = useSearchParams();
  const router = useRouter();
  const view = params?.get('view') ?? '';
  const admin = user?.role === 'ADMIN';
  const owner = user?.role === 'PRODUCT_OWNER';
  if (me.error) return <Trouble error={me.error} />;
  if (!me.data || !user) return <LinearProgress />;
  const home = me.data.enrolled ? 'workspace' : 'apply';
  const section =
    view === 'requests'
      ? 'requests'
      : admin
        ? 'vetting'
        : Object.hasOwn(provider, view)
          ? view
          : owner
            ? 'find'
            : home;
  const partner = Object.hasOwn(provider, section) || (!owner && !admin);
  const pages: Record<string, string> = admin
    ? { vetting: 'Provider review', requests: 'Requests' }
    : partner
      ? provider
      : { find: 'Find help', requests: 'Requests' };
  const current = partner && section === 'requests' ? 'engagements' : section;
  return (
    <Stack
      key={user.id}
      gap={{ xs: 2, md: 3 }}
      sx={{
        maxWidth: 1120,
        width: '100%',
        mx: 'auto',
        minWidth: 0,
        overflowWrap: 'anywhere',
        '& summary': { cursor: 'pointer', fontWeight: 600, color: 'primary.main' },
        '& > *': { minWidth: 0 },
      }}
    >
      <Stack
        component="nav"
        aria-label="Experts and teams"
        direction="row"
        alignItems="center"
        gap={1}
        sx={{ borderBottom: 1, borderColor: 'divider', pb: { xs: 1, md: 0 } }}
      >
        {partner && (
          <TextField
            select
            size="small"
            value={current}
            label="Expert menu"
            onChange={e => router.push(path(e.target.value))}
            sx={{ display: { md: 'none' }, flex: 1, minWidth: 0 }}
          >
            {Object.entries(pages).map(([id, name]) => (
              <MenuItem key={id} value={id}>
                {name}
              </MenuItem>
            ))}
          </TextField>
        )}
        <Stack
          direction="row"
          flexWrap="wrap"
          sx={{ display: { xs: partner ? 'none' : 'flex', md: 'flex' } }}
        >
          {Object.entries(pages).map(([id, name]) => (
            <Button
              key={id}
              component={Link}
              href={path(id)}
              aria-current={id === current ? 'page' : undefined}
              sx={{
                px: { xs: 1, md: 1.5 },
                py: 1.25,
                borderRadius: 0,
                borderBottom: 2,
                borderColor: id === current ? 'primary.main' : 'transparent',
                color: id === current ? 'primary.main' : 'text.secondary',
              }}
            >
              {name}
            </Button>
          ))}
        </Stack>
        {owner && (
          <Button
            size="small"
            component={Link}
            sx={{ ml: 'auto', minWidth: 0 }}
            href={path(partner ? 'find' : home)}
            endIcon={<IconArrowUpRight size={16} />}
          >
            {partner ? 'Find help' : me.data.enrolled ? 'My workspace' : 'Offer services'}
          </Button>
        )}
      </Stack>
      <Stack gap={2.5} key={params?.toString()}>
        {section === 'requests' || section === 'engagements' ? (
          <Requests providerOnly={section === 'engagements'} />
        ) : section === 'vetting' ? (
          <Vetting me={me.data} />
        ) : section === 'apply' ? (
          <Apply me={me.data} />
        ) : section === 'teams' ? (
          <Teams me={me.data} />
        ) : section === 'find' ? (
          <Find me={me.data} />
        ) : (
          <Workspace me={me.data} view={section} />
        )}
      </Stack>
    </Stack>
  );
}
