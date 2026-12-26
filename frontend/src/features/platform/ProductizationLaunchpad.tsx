'use client';

import { Alert, Button, Skeleton, Stack } from '@mui/material';
import { useSearchParams } from 'next/navigation';

import css from './home/home.module.css';
import { BackHome } from './home/HomeElements';
import { HelpHome, Records, WorkHistory } from './home/HomeLibrary';
import HomeOverview from './home/HomeOverview';
import { AllProducts } from './home/HomeProducts';
import { HomeReplies } from './home/HomeReplies';
import { useHomeData } from './home/useHomeData';

export default function ProductizationLaunchpad({ directory = false }: { directory?: boolean }) {
  const params = useSearchParams();
  const focus = directory ? 'products' : params?.get('focus') || '';
  const view = ['products', 'replies', 'help', 'records', 'workspaces'].includes(focus)
    ? focus
    : '';
  const data = useHomeData(view);
  return (
    <div className={css.home} key={view}>
      {view && <BackHome />}
      {data.loading ? (
        <Stack aria-label="Loading Home" role="status" spacing={2}>
          <Skeleton width="40%" height={48} />
          <Skeleton variant="rounded" height={144} />
        </Stack>
      ) : (
        <>
          {data.errors.length > 0 && (
            <Alert
              severity="warning"
              sx={{ mb: 3 }}
              action={
                <Button
                  color="inherit"
                  onClick={() => data.errors.forEach(e => void e.query.refetch())}
                >
                  Retry
                </Button>
              }
            >
              {data.productsFailed && data.errors.length === 1
                ? 'Your product list is unavailable.'
                : 'Could not load ' + data.errors.map(e => e.label).join(', ') + '.'}
            </Alert>
          )}
          {view === 'help' ? (
            <HelpHome data={data} />
          ) : view === 'records' ? (
            <Records data={data} />
          ) : view === 'workspaces' ? (
            <WorkHistory data={data} />
          ) : view === 'products' ? (
            data.productsFailed ? (
              <h1>All products</h1>
            ) : (
              <AllProducts data={data} />
            )
          ) : view === 'replies' ? (
            data.flags?.help ? (
              <HomeReplies data={data} />
            ) : (
              <h1>Specialist replies are unavailable.</h1>
            )
          ) : (
            <HomeOverview data={data} />
          )}
        </>
      )}
    </div>
  );
}
