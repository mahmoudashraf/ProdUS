import { Box, ButtonBase, Stack, Typography } from '@mui/material';
import { useQuery } from '@tanstack/react-query';
import { IconArrowRight, IconBriefcase, IconLayoutGrid, IconSparkles } from '@tabler/icons-react';
import NextLink from 'next/link';

import { getJson } from './api';
import { formatLabel } from './PlatformComponents';
import type {
  ProductProfile,
  ProjectWorkspace,
  ProductAiOpportunityContextResponse,
} from './types';

export default function ProductWorkLinks({
  product,
  focusWorkspace,
  activeWorkspaceCount,
  totalWorkspaceCount,
  onOpenWorkspaces,
  onOpenAiOpportunities,
}: {
  product: ProductProfile;
  focusWorkspace?: ProjectWorkspace | undefined;
  activeWorkspaceCount: number;
  totalWorkspaceCount: number;
  onOpenWorkspaces: () => void;
  onOpenAiOpportunities: () => void;
}) {
  const { data } = useQuery({
    queryKey: ['product-ai-opportunities', product.id],
    queryFn: () =>
      getJson<ProductAiOpportunityContextResponse>(`/products/${product.id}/ai-opportunities`),
    retry: false,
    staleTime: 30000,
  });
  const first = data?.hasAcceptedContext ? data.aiOpportunityReport?.useCases?.[0]?.title : '';
  const items = [
    {
      name: 'Workspaces',
      icon: IconLayoutGrid,
      onClick: onOpenWorkspaces,
      detail: focusWorkspace
        ? focusWorkspace.name +
          ' · ' +
          formatLabel(focusWorkspace.status) +
          (activeWorkspaceCount > 1 ? ' · +' + (activeWorkspaceCount - 1) + ' active' : '')
        : totalWorkspaceCount
          ? totalWorkspaceCount + ' past'
          : 'Organize work and assign a team',
    },
    {
      name: 'Browse services',
      icon: IconBriefcase,
      href: `/products/${product.id}?tab=services&view=browse`,
      detail: 'Find help for a specific problem',
    },
    {
      name: 'AI opportunities',
      icon: IconSparkles,
      onClick: onOpenAiOpportunities,
      detail: first || 'Explore where AI could help',
    },
  ];
  return (
    <Box
      sx={{
        display: 'grid',
        gridTemplateColumns: { xs: '1fr', md: 'repeat(3,minmax(0,1fr))' },
        gap: { xs: 0, md: 2 },
      }}
    >
      {items.map(({ name, detail, icon: Icon, href, onClick }) => (
        <ButtonBase
          key={name}
          {...(href ? { component: NextLink, href } : { onClick })}
          sx={{
            textAlign: 'left',
            gap: 1.5,
            py: 1.75,
            minWidth: 0,
            borderBottom: 1,
            borderColor: 'divider',
            '&:hover,&:focus-visible': { bgcolor: 'action.hover' },
            '& svg': { flexShrink: 0 },
          }}
        >
          <Icon size={22} stroke={1.7} />
          <Stack component="span" sx={{ flex: 1, minWidth: 0 }} spacing={0.5}>
            <Typography component="span" variant="h5">
              {name}
            </Typography>
            <Typography
              component="span"
              variant="body2"
              color="text.secondary"
              sx={{
                display: '-webkit-box',
                WebkitLineClamp: 2,
                WebkitBoxOrient: 'vertical',
                overflow: 'hidden',
              }}
            >
              {detail}
            </Typography>
          </Stack>
          <IconArrowRight size={17} />
        </ButtonBase>
      ))}
    </Box>
  );
}
