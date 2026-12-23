'use client';
import {
  Avatar,
  Badge,
  Box,
  Button,
  Drawer,
  IconButton,
  InputAdornment,
  Stack,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import {
  IconBell,
  IconBriefcase,
  IconBuildingCommunity,
  IconCompass,
  IconHash,
  IconHome,
  IconInbox,
  IconLogout,
  IconMenu2,
  IconMessages,
  IconSearch,
  IconSettings,
  IconUser,
  IconX,
  IconLayoutDashboard,
} from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { type ReactNode, useState } from 'react';

import useAuth from '@/hooks/useAuth';
import styles from '@/layout/MainLayout/Owner/owner.module.css';

import { networkApi } from './api';
import { needsReply, unread } from './networkModel';
import { initials, displayName } from './networkPresentation';
import { root } from './NetworkUI';
import { useRequests, useThreads } from './useNetwork';

export default function NetworkChrome({ children }: { children: ReactNode }) {
  const { user, signOut } = useAuth();
  const path = usePathname();
  const params = useSearchParams();
  const router = useRouter();
  const [drawer, show] = useState(false);
  const threads = useThreads();
  const { inbox, enabled } = useRequests();
  const notifications = useQuery({
    queryKey: ['network', 'notification-summary', user?.id],
    queryFn: networkApi.notificationSummary,
    refetchInterval: 30000,
    retry: false,
  });
  const count = threads.isError ? 0 : threads.data?.filter(t => unread(t, user?.id)).length || 0;
  const owner = user?.role === 'PRODUCT_OWNER';
  const admin = user?.role === 'ADMIN';
  const links = [
    { label: 'Home', icon: IconHome, slug: '' },
    ...(enabled
      ? [
          {
            label: 'Requests',
            slug: 'requests',
            icon: IconInbox,
            count: inbox.isError ? 0 : inbox.data?.filter(needsReply).length,
          },
        ]
      : []),
    { label: 'My work', slug: 'work', icon: IconBriefcase },
    { label: 'Messages', slug: 'messages', icon: IconMessages, count },
    {
      label: 'My teams',
      slug: 'team-profile',
      icon: IconBuildingCommunity,
      also: ['join-requests', 'trials'],
    },
    {
      label: 'Network',
      slug: 'directory',
      icon: IconCompass,
      also: ['experts', 'teams', 'formation', 'search'],
    },
    { label: 'Channels', slug: 'channels', icon: IconHash },
    ...(!owner ? [{ label: 'My profile', slug: 'profile', icon: IconUser }] : []),
    { label: 'Settings', slug: 'settings', icon: IconSettings },
  ];
  const name = user?.firstName
    ? [user.firstName, user.lastName].filter(Boolean).join(' ')
    : displayName(user?.email);
  const nav = (
    <Stack component="nav" aria-label="Specialist navigation" gap={0.5} p={1.5}>
      {links.map(({ label, icon: Icon, slug, ...item }) => {
        const current =
          path === root && params?.get('team') ? 'team-profile' : path?.split('/')[2] || '';
        const active = current === slug || ('also' in item && item.also?.includes(current));
        return (
          <Box
            key={label}
            sx={
              slug === 'team-profile' || slug === (owner ? 'settings' : 'profile')
                ? { borderTop: 1, borderColor: 'divider', mt: 1, pt: 1.5 }
                : {}
            }
          >
            <Button
              component={Link}
              href={root + (slug ? '/' + slug : '')}
              onClick={() => show(false)}
              aria-current={active ? 'page' : undefined}
              startIcon={<Icon size={20} stroke={1.7} />}
              fullWidth
              sx={{
                minHeight: 46,
                px: 2,
                justifyContent: 'flex-start',
                borderLeft: 3,
                borderColor: active ? 'primary.main' : 'transparent',
                color: active ? 'text.primary' : 'text.secondary',
                bgcolor: active ? 'background.paper' : 'transparent',
                fontWeight: active ? 700 : 500,
              }}
            >
              {label}
              {'count' in item && !!item.count && (
                <Box component="span" ml="auto" fontWeight={700}>
                  {item.count}
                </Box>
              )}
            </Button>
          </Box>
        );
      })}
      <Button
        component={Link}
        href={owner ? '/owner/project-cart' : admin ? '/dashboard' : '/dashboard?tools=delivery'}
        startIcon={<IconLayoutDashboard size={19} />}
        sx={{ minHeight: 46, justifyContent: 'flex-start', px: 2, color: 'text.secondary' }}
      >
        {owner ? 'Studio' : admin ? 'Dashboard' : 'Delivery tools'}
      </Button>
      <Button
        onClick={() => void signOut()}
        startIcon={<IconLogout size={19} />}
        sx={{ minHeight: 46, justifyContent: 'flex-start', px: 2, color: 'text.secondary' }}
      >
        Sign out
      </Button>
    </Stack>
  );
  return (
    <Box sx={{ minHeight: '100dvh', bgcolor: 'background.paper', color: 'text.primary' }}>
      <Stack
        component="header"
        direction="row"
        alignItems="center"
        gap={{ xs: 0.5, md: 3 }}
        sx={{
          position: 'sticky',
          top: 0,
          zIndex: 1000,
          bgcolor: 'background.paper',
          borderBottom: 1,
          borderColor: 'divider',
          height: { xs: 60, md: 70 },
          px: { xs: 1, md: 3 },
        }}
      >
        <IconButton
          aria-label="Open navigation"
          onClick={() => show(true)}
          sx={{ display: { md: 'none' } }}
        >
          <IconMenu2 />
        </IconButton>
        <Link href={root} className={styles.logo} aria-label="ProdUS home">
          <span />
          ProdUS
        </Link>
        <Box
          component="form"
          sx={{ display: { xs: 'none', md: 'block' }, width: '38%', maxWidth: 410, ml: 'auto' }}
          onSubmit={e => {
            e.preventDefault();
            const q = String(new FormData(e.currentTarget).get('search')).trim();
            router.push(root + '/search?q=' + encodeURIComponent(q));
          }}
        >
          <TextField
            key={params?.get('q')}
            defaultValue={params?.get('q') || ''}
            fullWidth
            name="search"
            placeholder="Find people, teams or posts"
            size="small"
            slotProps={{
              htmlInput: { 'aria-label': 'Search network' },
              input: {
                startAdornment: (
                  <InputAdornment position="start">
                    <IconSearch size={18} />
                  </InputAdornment>
                ),
              },
            }}
          />
        </Box>
        <Stack direction="row" alignItems="center" gap={0.5} ml="auto">
          <IconButton
            component={Link}
            href={root + '/search'}
            aria-label="Search"
            sx={{ display: { md: 'none' } }}
          >
            <IconSearch size={20} />
          </IconButton>
          <Tooltip title="Messages">
            <IconButton component={Link} href={root + '/messages'} aria-label="Messages">
              <Badge color="secondary" badgeContent={count}>
                <IconMessages size={21} />
              </Badge>
            </IconButton>
          </Tooltip>
          <Tooltip title="Notifications">
            <IconButton component={Link} href={root + '/notifications'} aria-label="Notifications">
              <Badge color="secondary" badgeContent={notifications.data?.unreadCount}>
                <IconBell size={21} />
              </Badge>
            </IconButton>
          </Tooltip>
          <Button
            component={Link}
            href={root + (owner ? '/settings' : '/profile')}
            aria-label={owner ? 'Account settings' : 'My profile'}
            sx={{ display: { xs: 'none', sm: 'flex' }, gap: 1, color: 'inherit' }}
          >
            <Avatar
              sx={{
                width: 34,
                height: 34,
                bgcolor: 'action.hover',
                color: 'inherit',
                fontSize: 14,
              }}
            >
              {initials(name)}
            </Avatar>
            <Typography noWrap maxWidth={160}>
              {name}
            </Typography>
          </Button>
        </Stack>
      </Stack>
      <Drawer open={drawer} onClose={() => show(false)}>
        <Box width="min(320px,88vw)">
          <IconButton
            aria-label="Close navigation"
            sx={{ ml: 2, mt: 1 }}
            onClick={() => show(false)}
          >
            <IconX />
          </IconButton>
          {nav}
        </Box>
      </Drawer>
      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: { xs: 'minmax(0,1fr)', md: '224px minmax(0,1fr)' },
          minHeight: 'calc(100dvh - 70px)',
        }}
      >
        <Box
          component="aside"
          sx={{
            display: { xs: 'none', md: 'block' },
            bgcolor: 'background.default',
            borderRight: 1,
            borderColor: 'divider',
          }}
        >
          <Box
            sx={{
              position: 'sticky',
              top: 70,
              maxHeight: 'calc(100dvh - 70px)',
              overflowY: 'auto',
              pt: 1,
            }}
          >
            {nav}
          </Box>
        </Box>
        <Box
          component="main"
          key={user?.id}
          sx={{
            p: { xs: 2, sm: 3, md: 4, lg: 5 },
            pb: { xs: 6, md: 9 },
            overflowWrap: 'anywhere',
            minWidth: 0,
            '& a:focus-visible,& button:focus-visible': {
              outline: '2px solid currentColor',
              outlineOffset: 1,
            },
            '& summary': { cursor: 'pointer' },
            '& a,& button,& input': { scrollMarginTop: 86 },
          }}
        >
          {children}
        </Box>
      </Box>
    </Box>
  );
}
