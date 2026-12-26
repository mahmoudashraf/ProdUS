'use client';
import { Container, AppBar, Box, CssBaseline, Toolbar, useMediaQuery } from '@mui/material';
import { styled, useTheme } from '@mui/material/styles';
import { usePathname } from 'next/navigation';
import { useEffect, useMemo, FC, ReactNode } from 'react';

// material-ui

// project imports
import { LAYOUT_CONST } from 'constant';
import useConfig from 'hooks/useConfig';
import { drawerWidth } from 'constants/index';

// Using Context API
import { useMenuState, useMenuActions } from 'contexts/MenuContext';

import AdminShell from './AdminShell';
import OwnerShell from './Owner/OwnerShell';
import useAuth from '@/hooks/useAuth';
import Header from './Header';
import HorizontalBar from './HorizontalBar';
import Sidebar from './Sidebar';

interface MainStyleProps {
  $open: boolean;
  $layout: string;
}

// styles
const Main = styled('main', {
  shouldForwardProp: prop => !['$open', '$layout'].includes(prop as string),
})<MainStyleProps>(({ theme, $open, $layout }) => ({
  ...theme.typography.mainContent,
  borderBottomLeftRadius: 0,
  borderBottomRightRadius: 0,
  ...(!$open && {
    transition: theme.transitions.create('margin', {
      easing: theme.transitions.easing.sharp,
      duration: theme.transitions.duration.shorter + 200,
    }),
    [theme.breakpoints.up('md')]: {
      marginLeft: $layout === LAYOUT_CONST.VERTICAL_LAYOUT ? -(drawerWidth - 72) : '20px',
      width: `calc(100% - ${drawerWidth}px)`,
      marginTop: $layout === LAYOUT_CONST.HORIZONTAL_LAYOUT ? 135 : 88,
    },
  }),
  ...($open && {
    transition: theme.transitions.create('margin', {
      easing: theme.transitions.easing.easeOut,
      duration: theme.transitions.duration.shorter + 200,
    }),
    marginLeft: $layout === LAYOUT_CONST.HORIZONTAL_LAYOUT ? '20px' : 0,
    marginTop: $layout === LAYOUT_CONST.HORIZONTAL_LAYOUT ? 135 : 88,
    width: `calc(100% - ${drawerWidth}px)`,
    [theme.breakpoints.up('md')]: {
      marginTop: $layout === LAYOUT_CONST.HORIZONTAL_LAYOUT ? 135 : 88,
    },
  }),
  [theme.breakpoints.down('md')]: {
    marginLeft: 0,
    padding: '16px',
    marginTop: 88,
    width: '100%',
  },
  [theme.breakpoints.down('sm')]: {
    marginLeft: 0,
    marginRight: 0,
    padding: '16px',
    marginTop: 88,
    width: '100%',
  },
}));

interface Props {
  children: ReactNode;
}

// ==============================|| MAIN LAYOUT ||============================== //

const MainLayout: FC<Props> = ({ children }) => {
  const {user}=useAuth();
  const path = usePathname();
  if (user?.role === 'ADMIN' && (path === '/dashboard' || path === '/experts' || path?.startsWith('/admin/'))) return <AdminShell>{children}</AdminShell>;
  return user?.role==='PRODUCT_OWNER'?<OwnerShell>{children}</OwnerShell>:<StandardLayout>{children}</StandardLayout>;
};

const StandardLayout: FC<Props> = ({children}) => {
  const theme = useTheme();
  const matchDownMd = useMediaQuery(theme.breakpoints.down('md'));

  // Using Context API
  const { drawerOpen } = useMenuState();
  const { setDrawerOpen } = useMenuActions();
  const { drawerType, container, layout } = useConfig();

  useEffect(() => {
    if (matchDownMd) {
      setDrawerOpen(false);
    } else if (drawerType === LAYOUT_CONST.DEFAULT_DRAWER) {
      setDrawerOpen(true);
    } else {
      setDrawerOpen(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [drawerType, matchDownMd]);

  const condition = layout === LAYOUT_CONST.HORIZONTAL_LAYOUT && !matchDownMd;

  const header = useMemo(
    () => (
      <Toolbar sx={{ p: condition ? '10px' : '16px' }}>
        <Header />
      </Toolbar>
    ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [layout, matchDownMd]
  );

  return (
    <Box sx={{ display: 'flex' }}>
      <CssBaseline />
      {/* header */}
      <AppBar
        enableColorOnDark
        position="fixed"
        color="inherit"
        elevation={0}
        sx={{
          bgcolor:
            theme.palette.mode === 'dark'
              ? 'rgba(14, 8, 39, 0.86)'
              : 'rgba(255, 255, 255, 0.86)',
          backdropFilter: 'blur(18px)',
          borderBottom: `1px solid ${theme.palette.divider}`,
        }}
      >
        {header}
      </AppBar>

      {/* horizontal menu-list bar */}
      {layout === LAYOUT_CONST.HORIZONTAL_LAYOUT && !matchDownMd && <HorizontalBar />}

      {/* drawer */}
      {(layout === LAYOUT_CONST.VERTICAL_LAYOUT || matchDownMd) && <Sidebar />}

      {/* main content */}
      <Main $open={drawerOpen} $layout={layout}>
        <Container
          maxWidth={container ? 'lg' : false}
          {...(!container && { sx: { px: { xs: 0 } } })}
        >
          {children}
        </Container>
      </Main>
    </Box>
  );
};

export default MainLayout;
