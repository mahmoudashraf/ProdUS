import {
  Avatar,
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  ClickAwayListener,
  Divider,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Grid,
  InputAdornment,
  List,
  ListItemButton,
  ListItemIcon,
  ListItemText,
  OutlinedInput,
  Paper,
  Popper,
  Stack,
  Switch,
  TextField,
  Typography,
} from '@mui/material';
import { useTheme } from '@mui/material/styles';
import { IconColorSwatch, IconHome, IconLogout, IconSearch, IconSettings } from '@tabler/icons-react';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { FormattedMessage } from 'react-intl';
import PerfectScrollbar from 'react-perfect-scrollbar';

import apiClient from '@/lib/api-client';
import { User } from '@/types/auth';
import useAuth from 'hooks/useAuth';
import useConfig from 'hooks/useConfig';
import MainCard from 'ui-component/cards/MainCard';
import Transitions from 'ui-component/extended/Transitions';

import Customization from '../../../Customization';
import OwnerAccount from '../../Owner/OwnerAccount';
import UpgradePlanCard from './UpgradePlanCard';

const User1 = '/assets/images/users/user-round.svg';

// ==============================|| PROFILE MENU ||============================== //

const ProfileSection = ({compact=false}:{compact?:boolean}) => {
  const theme = useTheme();
  const router = useRouter();
  const { borderRadius } = useConfig();
  // const navigate = useNavigate();

  const [sdm, setSdm] = useState(true);
  const [value, setValue] = useState('');
  const [notification, setNotification] = useState(false);
  const [selectedIndex, setSelectedIndex] = useState(-1);
  const { logout, user, refreshUser } = useAuth();
  const [open, setOpen] = useState(false);
  const [appearance, setAppearance] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [profileValues, setProfileValues] = useState({ firstName: '', lastName: '' });
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileError, setProfileError] = useState('');
  /**
   * anchorRef is used on different components and specifying one type leads to other components throwing an error
   * */
  const anchorRef = useRef<any>(null);
  const handleLogout = async () => {
    try {
      await logout();
    } catch (err) {
      console.error(err);
    }
  };

  const handleClose = (event: React.MouseEvent<HTMLDivElement> | MouseEvent | TouchEvent) => {
    if (anchorRef.current && anchorRef.current.contains(event.target)) {
      return;
    }

    setOpen(false);
  };

  const handleListItemClick = (
    event: React.MouseEvent<HTMLDivElement>,
    index: number,
    _route: string = ''
  ) => {
    setSelectedIndex(index);
    handleClose(event);

    if (_route) {
      router.push(_route);
    }
  };
  const handleToggle = () => {
    setOpen(prevOpen => !prevOpen);
  };

  const prevOpen = useRef(open);
  useEffect(() => {
    if (prevOpen.current === true && open === false) {
      anchorRef.current.focus();
    }

    prevOpen.current = open;
  }, [open]);

  useEffect(() => {
    setProfileValues({
      firstName: user?.firstName || '',
      lastName: user?.lastName || '',
    });
  }, [user?.firstName, user?.lastName]);

  const openAccountSettings = (event: React.MouseEvent<HTMLDivElement>) => {
    setSelectedIndex(0);
    handleClose(event);
    setProfileError('');
    setSettingsOpen(true);
  };

  const saveAccountSettings = async () => {
    if (!user) return;
    setProfileSaving(true);
    setProfileError('');
    try {
      const response = await apiClient.put<User>('/users/me', {
        ...user,
        firstName: profileValues.firstName.trim(),
        lastName: profileValues.lastName.trim(),
      });
      if (typeof window !== 'undefined' && localStorage.getItem('mock_user')) {
        localStorage.setItem('mock_user', JSON.stringify(response.data));
      }
      await refreshUser();
      setSettingsOpen(false);
    } catch (error: any) {
      setProfileError(
        error?.response?.data?.message || error?.message || 'Unable to save account settings.'
      );
    } finally {
      setProfileSaving(false);
    }
  };

  return (
    <>
      {compact?<OwnerAccount onEdit={()=>{setProfileError('');setSettingsOpen(true)}} onLogout={handleLogout}/>:<>
      <Chip
        sx={{
          height: '48px',
          alignItems: 'center',
          borderRadius: '27px',
          transition: 'all .2s ease-in-out',
          borderColor:
            theme.palette.mode === 'dark' ? theme.palette.dark.main : theme.palette.primary.light,
          backgroundColor:
            theme.palette.mode === 'dark' ? theme.palette.dark.main : theme.palette.primary.light,
          '&[aria-controls="menu-list-grow"], &:hover': {
            borderColor: theme.palette.primary.main,
            background: `${theme.palette.primary.main}!important`,
            color: theme.palette.primary.light,
            '& svg': {
              stroke: theme.palette.primary.light,
            },
          },
          '& .MuiChip-label': {
            lineHeight: 0,
          },
        }}
        icon={
          <Avatar
            component="div"
            src={User1}
            sx={
              {
                ...theme.typography.mediumAvatar,
                margin: '8px 0 8px 8px !important',
                cursor: 'pointer',
              } as any
            }
            ref={anchorRef}
            aria-controls={open ? 'menu-list-grow' : undefined}
            aria-haspopup="true"
            color="inherit"
            alt="user images"
          />
        }
        aria-label="Account menu"
        label={<IconSettings stroke={1.5} size="24px" color={theme.palette.primary.main} />}
        variant="outlined"
        ref={anchorRef}
        aria-controls={open ? 'menu-list-grow' : undefined}
        aria-haspopup="true"
        onClick={handleToggle}
        color="primary"
      />
      <Popper
        placement="bottom-end"
        open={open}
        anchorEl={anchorRef.current}
        role={undefined}
        transition
        disablePortal
        modifiers={[
          {
            name: 'offset',
            options: {
              offset: [0, 14],
            },
          },
        ]}
      >
        {({ TransitionProps }) => (
          <ClickAwayListener onClickAway={handleClose}>
            <Transitions in={open} {...TransitionProps}>
              <Paper>
                {open && (
                  <MainCard
                    border={false}
                    elevation={16}
                    content={false}
                    boxShadow
                    shadow={theme.shadows[16]}
                  >
                    <Box sx={{ p: 2, pb: 0 }}>
                      <Stack>
                        <Stack direction="row" spacing={0.5} alignItems="center">
                          <Typography variant="h4">Good Morning,</Typography>
                          <Typography component="span" variant="h4" sx={{ fontWeight: 400 }}>
                            {user?.firstName ? `${user.firstName} ${user.lastName}` : user?.email}
                          </Typography>
                        </Stack>
                        <Typography variant="subtitle2">
                          {user?.role?.replaceAll('_', ' ') || 'Platform user'}
                        </Typography>
                      </Stack>
                      <OutlinedInput
                        sx={{ width: '100%', pr: 1, pl: 2, my: 2 }}
                        id="input-search-profile"
                        value={value}
                        onChange={e => setValue(e.target.value)}
                        placeholder="Search profile options"
                        startAdornment={
                          <InputAdornment position="start">
                            <IconSearch stroke={1.5} size="16px" color={theme.palette.grey[500]} />
                          </InputAdornment>
                        }
                        aria-describedby="search-helper-text"
                        inputProps={{
                          'aria-label': 'weight',
                        }}
                      />
                      <Divider />
                    </Box>
                    <PerfectScrollbar
                      style={{
                        height: '100%',
                        maxHeight: 'calc(100vh - 250px)',
                        overflowX: 'hidden',
                      }}
                    >
                      <Box sx={{ p: 2, pt: 0 }}>
                        <UpgradePlanCard />
                        <Divider />
                        <Card
                          sx={{
                            bgcolor:
                              theme.palette.mode === 'dark'
                                ? theme.palette.dark[800]
                                : theme.palette.primary.light,
                            my: 2,
                          }}
                        >
                          <CardContent>
                            <Grid container spacing={3} direction="column">
                              <Grid>
                                <Grid container alignItems="center" justifyContent="space-between">
                                  <Grid>
                                    <Typography variant="subtitle1">Start DND Mode</Typography>
                                  </Grid>
                                  <Grid>
                                    <Switch
                                      color="primary"
                                      checked={sdm}
                                      onChange={e => setSdm(e.target.checked)}
                                      name="sdm"
                                      size="small"
                                    />
                                  </Grid>
                                </Grid>
                              </Grid>
                              <Grid>
                                <Grid container alignItems="center" justifyContent="space-between">
                                  <Grid>
                                    <Typography variant="subtitle1">Allow Notifications</Typography>
                                  </Grid>
                                  <Grid>
                                    <Switch
                                      checked={notification}
                                      onChange={e => setNotification(e.target.checked)}
                                      name="sdm"
                                      size="small"
                                    />
                                  </Grid>
                                </Grid>
                              </Grid>
                            </Grid>
                          </CardContent>
                        </Card>
                        <Divider />
                        <List
                          component="nav"
                          sx={{
                            width: '100%',
                            maxWidth: 350,
                            minWidth: 300,
                            backgroundColor: theme.palette.background.paper,
                            borderRadius: '10px',
                            [theme.breakpoints.down('md')]: {
                              minWidth: '100%',
                            },
                            '& .MuiListItemButton-root': {
                              mt: 0.5,
                            },
                          }}
                        >
                          <ListItemButton
                            sx={{ borderRadius: `${borderRadius}px` }}
                            selected={selectedIndex === 0}
                            onClick={openAccountSettings}
                          >
                            <ListItemIcon>
                              <IconSettings stroke={1.5} size="20px" />
                            </ListItemIcon>
                            <ListItemText
                              primary={
                                <Typography variant="body2">
                                  <FormattedMessage id="account-settings" />
                                </Typography>
                              }
                            />
                          </ListItemButton>
                          <ListItemButton
                            sx={{ borderRadius: `${borderRadius}px` }}
                            onClick={() => {
                              setOpen(false);
                              setAppearance(true);
                            }}
                          >
                            <ListItemIcon>
                              <IconColorSwatch stroke={1.5} size="20px" />
                            </ListItemIcon>
                            <ListItemText primary="Display settings" />
                          </ListItemButton>
                          <ListItemButton
                            sx={{ borderRadius: `${borderRadius}px` }}
                            selected={selectedIndex === 1}
                            onClick={(event: React.MouseEvent<HTMLDivElement>) =>
                              handleListItemClick(
                                event,
                                1,
                                '/dashboard'
                              )
                            }
                          >
                            <ListItemIcon>
                              <IconHome stroke={1.5} size="20px" />
                            </ListItemIcon>
                            <ListItemText
                              primary={
                                <Grid container spacing={1} justifyContent="space-between">
                                  <Grid>
                                    <Typography variant="body2">Home</Typography>
                                  </Grid>
                                  <Grid>
                                    <Chip
                                      label="Products"
                                      size="small"
                                      color="warning"
                                      sx={{ '& .MuiChip-label': { mt: 0.25 } }}
                                    />
                                  </Grid>
                                </Grid>
                              }
                            />
                          </ListItemButton>
                          <ListItemButton
                            sx={{ borderRadius: `${borderRadius}px` }}
                            selected={selectedIndex === 4}
                            onClick={handleLogout}
                          >
                            <ListItemIcon>
                              <IconLogout stroke={1.5} size="20px" />
                            </ListItemIcon>
                            <ListItemText
                              primary={
                                <Typography variant="body2">
                                  <FormattedMessage id="logout" />
                                </Typography>
                              }
                            />
                          </ListItemButton>
                        </List>
                      </Box>
                    </PerfectScrollbar>
                  </MainCard>
                )}
              </Paper>
            </Transitions>
          </ClickAwayListener>
        )}
      </Popper>
      </>}
      {!compact && <Customization controlled={{ open: appearance, close: () => setAppearance(false) }} />}
      <Dialog open={settingsOpen} onClose={() => setSettingsOpen(false)} fullWidth maxWidth="sm">
        <DialogTitle>Account settings</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ pt: 1 }}>
            {profileError && <Alert severity="error">{profileError}</Alert>}
            <TextField label="Email" value={user?.email || ''} disabled fullWidth />
            <TextField
              label="First name"
              value={profileValues.firstName}
              onChange={event =>
                setProfileValues(current => ({ ...current, firstName: event.target.value }))
              }
              fullWidth
            />
            <TextField
              label="Last name"
              value={profileValues.lastName}
              onChange={event =>
                setProfileValues(current => ({ ...current, lastName: event.target.value }))
              }
              fullWidth
            />
            <TextField
              label="Role"
              value={user?.role?.replaceAll('_', ' ') || ''}
              disabled
              fullWidth
            />
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setSettingsOpen(false)} disabled={profileSaving}>
            Cancel
          </Button>
          <Button
            variant="contained"
            onClick={saveAccountSettings}
            disabled={profileSaving || !user}
          >
            Save changes
          </Button>
        </DialogActions>
      </Dialog>
    </>
  );
};

export default ProfileSection;
