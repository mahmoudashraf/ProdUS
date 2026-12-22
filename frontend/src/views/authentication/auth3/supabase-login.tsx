'use client';

import { Divider, Grid, Stack, Typography, useMediaQuery } from '@mui/material';
import { useTheme } from '@mui/material/styles';
import { useState, useEffect } from 'react';
import { inviteOnly, registrationOpen, startHint } from '@/utils/founderStart';
import Link from 'next/link';

import AuthSupabaseLogin from '@/components/authentication/auth-forms/AuthSupabaseLogin';
import AuthCardWrapper from '@/components/authentication/AuthCardWrapper';
import AuthWrapper1 from '@/components/authentication/AuthWrapper1';
import AuthFooter from '@/components/ui-component/cards/AuthFooter';
import Logo from '@/components/ui-component/Logo';

const SupabaseLogin = () => {
  const [intent,setIntent] = useState(startHint(''));
  useEffect(()=>setIntent(startHint(window.location.search)),[]);
  const theme = useTheme();
  const matchDownSM = useMediaQuery(theme.breakpoints.down('md'));

  return (
    <AuthWrapper1>
      <Grid container direction="column" justifyContent="flex-end" sx={{ minHeight: '100vh' }}>
        <Grid size={{ xs: 12 }}>
          <Grid
            container
            justifyContent="center"
            alignItems="center"
            sx={{ minHeight: 'calc(100vh - 68px)' }}
          >
            <Grid sx={{ m: { xs: 1, sm: 3 }, mb: 0 }}>
              <AuthCardWrapper>
                <Grid container spacing={2} alignItems="center" justifyContent="center">
                  <Grid sx={{ mb: 3 }}>
                    <Link href="/" aria-label="ProdUS home" style={{ color: 'inherit', textDecoration: 'none' }}>
                      <Logo />
                    </Link>
                  </Grid>
                  <Grid size={{ xs: 12 }}>
                    <Grid
                      container
                      direction={matchDownSM ? 'column-reverse' : 'row'}
                      alignItems="center"
                      justifyContent="center"
                    >
                      <Grid>
                        <Stack alignItems="center" justifyContent="center" spacing={1}>
                          <Typography
                            color={theme.palette.secondary.main}
                            gutterBottom
                            variant={matchDownSM ? 'h3' : 'h2'}
                          >
                            Welcome to ProdUS
                          </Typography>
                          <Typography
                            variant="caption"
                            fontSize="16px"
                            textAlign={matchDownSM ? 'center' : 'inherit'}
                          >
                            {intent.label ? 'Next: ' + intent.label : 'Enter your credentials to continue'}
                          </Typography>
                        </Stack>
                      </Grid>
                    </Grid>
                  </Grid>
                  <Grid size={{ xs: 12 }}>
                    <AuthSupabaseLogin />
                  </Grid>
                  <Grid size={{ xs: 12 }}>
                    <Divider />
                  </Grid>
                  <Grid size={{ xs: 12 }}>
                    <Grid container direction="column" alignItems="center" size={{ xs: 12 }}>
                      {!registrationOpen ? <Typography color="text.secondary" textAlign="center">
                        {inviteOnly ? 'Demo access is by invitation. Use the email address on your invitation.' : 'Sign in with an existing account. New registrations are closed.'}
                      </Typography> : <Typography
                        component={Link}
                        href={'/register'+intent.suffix}
                        variant="subtitle1"
                        sx={{ textDecoration: 'none' }}
                      >
                        Don&apos;t have an account?
                      </Typography>}
                    </Grid>
                  </Grid>
                </Grid>
              </AuthCardWrapper>
            </Grid>
          </Grid>
        </Grid>
        <Grid size={{ xs: 12 }} sx={{ px: 3, pb: 3, pt: 1 }}>
          <AuthFooter />
        </Grid>
      </Grid>
    </AuthWrapper1>
  );
};

export default SupabaseLogin;
