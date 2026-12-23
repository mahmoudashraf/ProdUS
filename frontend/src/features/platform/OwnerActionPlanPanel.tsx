'use client';

import { Box, Button, Stack, Typography } from '@mui/material';
import { IconBriefcase, IconListCheck, IconReportSearch } from '@tabler/icons-react';
import Link from 'next/link';

import { OpportunitySteps } from './opportunities/Plan';
import type { OwnerActionGroup } from './ownerWorkspaceDerivedState';
import { ServiceSteps } from './services/Detail';
import { available, serviceUrl } from './services/model';
import { ReviewPage, Split, Row } from './technical/ReviewLayout';
import type { ServiceModule } from './types';

type OwnerActionPlanPanelProps = {
  productId: string;
  modules: ServiceModule[];
  ownerActionGroups: OwnerActionGroup[];
  onOpenServicesRecommend: () => void;
};

export default function OwnerActionPlanPanel({
  productId,
  modules,
  ownerActionGroups,
  onOpenServicesRecommend,
}: OwnerActionPlanPanelProps) {
  const base = '/products/' + productId;
  return (
    <ReviewPage back="Product Details" parent={base} title="Action Plan">
      <Split
        aside={
          <>
            <Typography variant="h4">Review the priorities</Typography>
            <Row
              icon={<IconReportSearch size={20} />}
              title="Product assessment"
              href={base + '?tab=actions&view=diagnosis'}
            />
            <Row
              icon={<IconListCheck size={20} />}
              title="Findings and services"
              href={base + '?tab=actions&view=map'}
            />
            <Row
              icon={<IconBriefcase size={20} />}
              title="Services"
              href={serviceUrl(productId)}
              hint="Choose work or find a specialist"
            />
          </>
        }
      >
        <ServiceSteps productId={productId} />
        <OpportunitySteps productId={productId} />
        {ownerActionGroups.map(group => (
          <Stack key={group.label} gap={1.25}>
            <Typography variant="h4">{group.label}</Typography>
            {group.items.length ? (
              group.items.map((item, i) => {
                const m = modules.find(s => available(s) && s.name === item.service);
                return (
                  <Box key={i} sx={{ borderTop: 1, borderColor: 'divider', pt: 1.5 }}>
                    <Typography fontWeight={650}>{item.title}</Typography>
                    <Typography color="text.secondary" my={0.6}>
                      {item.detail}
                    </Typography>
                    {item.proof && (
                      <Typography color="text.secondary" variant="body2">
                        Source: {item.proof}
                      </Typography>
                    )}
                    <Typography fontWeight={550} mt={0.5}>
                      {item.action}
                    </Typography>
                    {m ? (
                      <Button
                        component={Link}
                        href={serviceUrl(productId, 'detail', {
                          serviceId: m.id,
                          source: 'actions',
                        })}
                      >
                        Review {m.name}
                      </Button>
                    ) : item.service ? (
                      <Button onClick={onOpenServicesRecommend}>Review services</Button>
                    ) : null}
                  </Box>
                );
              })
            ) : (
              <Typography color="text.secondary">No actions here.</Typography>
            )}
          </Stack>
        ))}
      </Split>
    </ReviewPage>
  );
}
