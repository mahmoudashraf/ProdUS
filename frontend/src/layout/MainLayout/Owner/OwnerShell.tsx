import { Box, CssBaseline, Drawer, IconButton, Tooltip, useMediaQuery } from '@mui/material';
import { alpha, useTheme } from '@mui/material/styles';
import { IconMenu2, IconX, IconSearch, IconFolder } from '@tabler/icons-react';
import Link from 'next/link';
import { useEffect, useState, type ReactNode } from 'react';

import { LAYOUT_CONST } from '@/constant';
import { home, routes } from '@/features/platform/home/homeModel';
import useConfig from '@/hooks/useConfig';

import NotificationSection from '../Header/NotificationSection';
import ProfileSection from '../Header/ProfileSection';

import css from './owner.module.css';
import OwnerMenu from './OwnerMenu';
import { useOwnerLocation } from './useOwnerLocation';

export default function OwnerShell({ children }: { children: ReactNode }) {
  const loc = useOwnerLocation();
  const { layout, drawerType, container } = useConfig();
  const [open, setOpen] = useState(false);
  const theme = useTheme();
  const { palette: p } = theme;
  const mobile = useMediaQuery('(max-width:899.95px)');
  const [compact, setCompact] = useState(drawerType === LAYOUT_CONST.MINI_DRAWER);
  useEffect(() => setOpen(false), [mobile, loc.productId, loc.pathname, loc.tab]);
  useEffect(() => setCompact(drawerType === LAYOUT_CONST.MINI_DRAWER), [drawerType]);
  const horizontal = !mobile && layout === LAYOUT_CONST.HORIZONTAL_LAYOUT && !loc.productId;
  const top = horizontal || (mobile && !loc.productId);
  const dark = p.mode === 'dark';
  const toggle = () => (mobile ? setOpen(!open) : setCompact(!compact));
  const showNav = !mobile || !loc.productId;
  const close = () => setOpen(false);
  const light = loc.dashboard || loc.pathname === '/products';
  const label = loc.productId ? loc.productName || 'Product' : loc.location || loc.active;
  const style = {
    '--owner-ink': p.text.primary,
    '--owner-muted': p.text.secondary,
    '--owner-paper': p.background.paper,
    '--owner-edge': p.divider,
    '--owner-cool': dark ? alpha(p.secondary.main, 0.12) : p.grey[50],
    '--owner-warm': alpha(p.primary.main, dark ? 0.14 : 0.095),
    '--owner-primary': p.primary.main,
    '--owner-on-primary': p.getContrastText(p.primary.main),
    '--owner-accent': dark ? p.primary.light : p.primary[800] || p.text.primary,
    '--owner-focus': p.text.primary,
    '--owner-warning': alpha(p.error.main, 0.09),
    '--owner-alert': dark ? p.error.light : p.error.dark,
  };
  return (
    <Box className={css.shell} sx={style} data-top={top} data-small={!top && !mobile && compact}>
      <CssBaseline />
      <header className={css.header}>
        {!top && (
          <IconButton
            onClick={toggle}
            aria-label={mobile ? 'Product navigation' : compact ? 'Expand menu' : 'Collapse menu'}
            aria-expanded={mobile ? open : !compact}
            sx={{ color: 'inherit' }}
          >
            <IconMenu2 size={20} />
          </IconButton>
        )}
        <Link className={css.logo} href={home} aria-label="ProdUS home" prefetch={false}>
          <span />
          ProdUS
        </Link>
        <span className={css.context} title={label}>
          {label}
        </span>
        <div className={css.tools}>
          {mobile && !loc.productId && (
            <Tooltip title="Saved work">
              <IconButton
                component={Link}
                href={routes.records}
                aria-label="Saved work"
                color="inherit"
                aria-current={loc.active === 'Saved work' ? 'page' : undefined}
              >
                <IconFolder size={20} />
              </IconButton>
            </Tooltip>
          )}
          {!loc.productId && loc.pathname !== '/products' && loc.focus !== 'products' && (
            <Tooltip title="Search products">
              <IconButton
                component={Link}
                color="inherit"
                href={routes.products}
                aria-label="Search products"
              >
                <IconSearch size={20} />
              </IconButton>
            </Tooltip>
          )}
          <NotificationSection compact />
          <ProfileSection compact />
        </div>
      </header>
      {showNav ? (
        <aside className={css.side}>
          <OwnerMenu
            key={loc.productId + String(loc.tab === 'workspaces')}
            loc={loc}
            close={close}
          />
        </aside>
      ) : (
        <Drawer open={open} onClose={close} sx={style} PaperProps={{ className: css.drawer! }}>
          <IconButton
            aria-label="Close navigation"
            sx={{ alignSelf: 'flex-end', m: 1 }}
            onClick={close}
          >
            <IconX />
          </IconButton>
          <OwnerMenu loc={loc} close={close} />
        </Drawer>
      )}
      <main className={light ? css.main : css.internal}>
        <Box sx={{ minWidth: 0, maxWidth: container ? 'lg' : undefined, mx: 'auto' }}>
          {children}
        </Box>
      </main>
    </Box>
  );
}
