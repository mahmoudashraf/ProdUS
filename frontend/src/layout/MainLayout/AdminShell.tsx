'use client';

import { Box, CssBaseline, Drawer, IconButton, Tooltip, useMediaQuery } from '@mui/material';
import { alpha, useTheme } from '@mui/material/styles';
import {
  IconMenu2,
  IconX,
  IconLayoutDashboard,
  IconScan,
  IconSparkles,
  IconListCheck,
  IconFilePencil,
  IconBriefcase,
  IconBooks,
  IconUsers,
  IconMessages,
  IconMail,
  IconWorld,
  IconBell,
} from '@tabler/icons-react';
import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { useEffect, useState, type ReactNode } from 'react';

import { LAYOUT_CONST } from '@/constant';
import useConfig from '@/hooks/useConfig';

import NotificationSection from './Header/NotificationSection';
import ProfileSection from './Header/ProfileSection';
import css from './Owner/owner.module.css';

const groups = [
  ['', [['Overview', '/dashboard', IconLayoutDashboard]]],
  [
    'Reviews',
    [
      ['Scanners', '/admin/scanners', IconScan],
      ['Skill Studio', '/admin/skills', IconFilePencil],
      ['AI suggestions', '/admin/recommendations', IconSparkles],
      ['Diagnosis quality', '/admin/diagnosis-quality', IconListCheck],
    ],
  ],
  [
    'Delivery',
    [
      ['Portfolio', '/dashboard?view=pipeline', IconBriefcase],
      ['Service catalog', '/admin/catalog', IconBooks],
      ['Teams', '/admin/teams', IconUsers],
      ['Provider review', '/experts', IconListCheck],
      ['Network', '/expert-network', IconWorld],
    ],
  ],
  [
    'Communication',
    [
      ['Support', '/dashboard?view=alerts', IconMessages],
      ['Deliveries', '/dashboard?view=operations', IconMail],
      ['Notifications', '/dashboard?view=notifications', IconBell],
    ],
  ],
] as const;

export default function AdminShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const params = useSearchParams();
  const view = params?.get('view');
  const route =
    pathname === '/dashboard' && view
      ? view === 'ai'
        ? '/admin/recommendations'
        : view === 'teams'
          ? '/admin/teams'
          : '/dashboard?view=' + view
      : pathname;
  const { palette: p } = useTheme();
  const { drawerType, layout, container } = useConfig();
  const mobile = useMediaQuery('(max-width:899.95px)');
  const [open, setOpen] = useState(false);
  const [compact, setCompact] = useState(false);
  useEffect(() => setCompact(drawerType === LAYOUT_CONST.MINI_DRAWER), [drawerType]);
  useEffect(() => setOpen(false), [mobile, pathname, params]);
  const top = !mobile && layout === LAYOUT_CONST.HORIZONTAL_LAYOUT;
  const mini = !mobile && !top && compact;
  const close = () => setOpen(false);
  const style = {
    '--owner-ink': p.text.primary,
    '--owner-muted': p.text.secondary,
    '--owner-paper': p.background.paper,
    '--owner-edge': p.divider,
    '--owner-cool': p.mode === 'dark' ? alpha(p.secondary.main, 0.1) : p.grey[50],
    '--owner-primary': p.primary.main,
    '--owner-warm': alpha(p.primary.main, 0.12),
    '--owner-accent': p.mode === 'dark' ? p.primary.light : p.primary[800] || p.text.primary,
    '--owner-focus': p.text.primary,
  };
  const menu = (
    <Box
      component="nav"
      className={css.nav}
      aria-label="Administration"
      sx={{
        '& a': { fontSize: '14px', minHeight: 44 },
        '& a[aria-current]': { backgroundColor: 'var(--owner-warm)' },
      }}
    >
      {groups.map(([section, links]) => (
        <Box key={section} sx={{ display: 'contents' }}>
          {!mini && !top && section && (
            <Box sx={{ fontWeight: 600, fontSize: 12, px: 1.8, mt: 1.75, mb: 0.25 }}>{section}</Box>
          )}
          {links.map(([name, href, Icon]) => (
            <Tooltip key={href} title={mini ? name : ''} placement="right">
              <Link
                prefetch={false}
                href={href}
                onClick={close}
                aria-current={route === href ? 'page' : undefined}
              >
                <Icon size={19} stroke={1.8} />
                <span>{name}</span>
              </Link>
            </Tooltip>
          ))}
        </Box>
      ))}
    </Box>
  );
  return (
    <Box className={css.shell} data-top={top} data-small={mini} sx={style}>
      <CssBaseline />
      <header className={css.header}>
        {!top && (
          <IconButton
            aria-label={mobile ? 'Administration menu' : mini ? 'Expand menu' : 'Collapse menu'}
            aria-expanded={mobile ? open : !mini}
            onClick={() => (mobile ? setOpen(true) : setCompact(!compact))}
            color="inherit"
          >
            <IconMenu2 size={20} />
          </IconButton>
        )}
        <Link prefetch={false} className={css.logo} href="/dashboard" aria-label="ProdUS overview">
          <span />
          ProdUS
        </Link>
        <span className={css.context}>Administration</span>
        <div className={css.tools}>
          <NotificationSection compact />
          <ProfileSection compact />
        </div>
      </header>
      {mobile ? (
        <Drawer open={open} onClose={close} PaperProps={{ className: css.drawer!, sx: style }}>
          <IconButton aria-label="Close menu" onClick={close} sx={{ alignSelf: 'end', m: 1 }}>
            <IconX />
          </IconButton>
          {menu}
        </Drawer>
      ) : (
        <aside className={css.side}>{menu}</aside>
      )}
      <main className={css.main}>
        <Box
          sx={{
            maxWidth: container ? 940 : 1040,
            mx: 'auto',
            px: { xs: 2, sm: 4, lg: 5 },
            pt: { xs: 2.5, sm: 4 },
            pb: 12,
            overflowWrap: 'anywhere',
          }}
        >
          {children}
        </Box>
      </main>
    </Box>
  );
}
