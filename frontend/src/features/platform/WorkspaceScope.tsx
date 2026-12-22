'use client';
import { Typography } from '@mui/material';
import { useQuery } from '@tanstack/react-query';
import { getJson } from './api';
import type { PackageModule } from './types';

export default function WorkspaceScope({ workspaceId }: { workspaceId: string }) {
  const services = useQuery({
    queryKey: ['workspaces', workspaceId, 'services'],
    queryFn: () => getJson<PackageModule[]>('/workspaces/' + workspaceId + '/services'),
    staleTime: 30000,
    retry: false,
  });
  const items = services.data || [];
  return (
    <Typography variant="body2" color="text.secondary" sx={{ overflowWrap: 'anywhere' }}>
      {services.isError
        ? 'Service list unavailable'
        : services.isLoading
          ? 'Checking services...'
          : items.length
            ? items
                .slice(0, 2)
                .map(item => item.serviceModule.name)
                .join(' · ') + (items.length > 2 ? ' + ' + (items.length - 2) + ' more' : '')
            : 'No services assigned yet'}
    </Typography>
  );
}
