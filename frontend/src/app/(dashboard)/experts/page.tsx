'use client';

import { Button, LinearProgress, Stack } from '@mui/material';
import {
  IconArrowUpRight,
  IconBook2,
  IconBriefcase,
  IconUser,
  IconUsers,
} from '@tabler/icons-react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';

import { Apply } from '@/features/platform/talent/Apply';
import { Trouble } from '@/features/platform/talent/Fields';
import { Find } from '@/features/platform/talent/Find';
import { Knowledge } from '@/features/platform/talent/Knowledge';
import { type Me, useTalent } from '@/features/platform/talent/model';
import { Opportunities } from '@/features/platform/talent/Opportunities';
import { Requests } from '@/features/platform/talent/Requests';
import { Teams } from '@/features/platform/talent/Teams';
import { Vetting } from '@/features/platform/talent/Vetting';
import { Workspace } from '@/features/platform/talent/Workspace';
import useAuth from '@/hooks/useAuth';

const provider = {
  workspace: 'Work',
  teams: 'Teams',
  knowledge: 'Knowledge',
  apply: 'My profile',
};
const icons = { workspace: IconBriefcase, teams: IconUsers, knowledge: IconBook2, apply: IconUser };
const subviews: Record<string, string> = {
  checks: 'workspace',
  opportunities: 'workspace',
  engagements: 'workspace',
  rates: 'apply',
  reputation: 'workspace',
};
const path = (view: string) => '/experts?view=' + view;

export default function Experts() {
  const { user } = useAuth();
  const me = useTalent<Me>('me');
  const params = useSearchParams();
  const view = params?.get('view') ?? '';
  const admin = user?.role === 'ADMIN';
  const owner = user?.role === 'PRODUCT_OWNER';
  if (me.error) return <Trouble error={me.error} />;
  if (!me.data || !user) return <LinearProgress />;
  const home = me.data.enrolled ? 'workspace' : 'apply';
  const section =
    view === 'notices' && owner
      ? 'notices'
      : view === 'requests'
        ? 'requests'
        : admin
          ? 'vetting'
          : Object.hasOwn(provider, view) || Object.hasOwn(subviews, view)
            ? view
            : owner
              ? 'find'
              : home;
  const partner =
    Object.hasOwn(provider, section) || Object.hasOwn(subviews, section) || (!owner && !admin);
  const pages: Record<string, string> = admin
    ? { vetting: 'Provider review', requests: 'Requests' }
    : partner
      ? provider
      : { find: 'Find help', notices: 'My checks', requests: 'Requests' };
  const current = partner && section === 'requests' ? 'workspace' : (subviews[section] ?? section);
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
        direction={{ xs: 'column', sm: 'row' }}
        alignItems={{ xs: 'stretch', sm: 'center' }}
        gap={{ xs: partner ? 0 : 1, sm: 1 }}
        sx={{ borderBottom: 1, borderColor: 'divider', pb: { xs: 1, md: 0 } }}
      >
        <Stack direction="row" sx={{ flex: 1, minWidth: 0 }}>
          {Object.entries(pages).map(([id, name]) => {
            const Icon = icons[id as keyof typeof icons];
            return (
              <Button
                key={id}
                component={Link}
                href={path(id)}
                aria-current={id === current ? 'page' : undefined}
                sx={{
                  minWidth: 0,
                  gap: 0.75,
                  flex: { xs: '1 1 auto', sm: 'none' },
                  flexDirection: { xs: 'column', md: 'row' },
                  px: { xs: 0.5, sm: 1, md: 1.5 },
                  fontSize: { xs: 12, sm: 14 },
                  py: 1.25,
                  borderRadius: 0,
                  borderBottom: 2,
                  borderColor: id === current ? 'primary.main' : 'transparent',
                  color: id === current ? 'primary.main' : 'text.secondary',
                }}
              >
                {Icon && <Icon size={18} aria-hidden />}
                {name}
              </Button>
            );
          })}
        </Stack>
        {owner && (
          <Button
            size="small"
            component={Link}
            sx={{
              ml: 'auto',
              minWidth: 0,
              alignSelf: 'center',
              display: { xs: partner ? 'none' : 'inline-flex', sm: 'inline-flex' },
            }}
            href={path(partner ? 'find' : home)}
            endIcon={<IconArrowUpRight size={16} />}
          >
            {partner ? 'Find an expert' : me.data.enrolled ? 'My workspace' : 'Offer services'}
          </Button>
        )}
      </Stack>
      <Stack gap={2.5} key={params?.toString()}>
        {section === 'notices' || section === 'checks' ? (
          <Opportunities me={me.data} mine={section === 'notices'} />
        ) : section === 'requests' || section === 'engagements' ? (
          <Requests providerOnly={section === 'engagements'} />
        ) : section === 'vetting' ? (
          <Vetting me={me.data} />
        ) : section === 'apply' ? (
          <Apply me={me.data} />
        ) : section === 'knowledge' ? (
          <Knowledge owner={owner} me={me.data} />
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
