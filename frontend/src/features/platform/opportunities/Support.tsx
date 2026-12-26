import { Typography, Box, Button } from '@mui/material';
import Link from 'next/link';
import {serviceUrl} from '../services/model';
import { IconUsers, IconBriefcase, IconListCheck } from '@tabler/icons-react';
import { useDecisions, useHomeCapabilities } from '../home/useHomeData';
import { estimate } from '../journey/journey';
import { matching, OfferSummary } from '../journey/Support';
import { ReviewPage, Split, Next, Row } from '../technical/ReviewLayout';
import { formatLabel } from '../platformTheme';
import {
  confidence,
  title,
  route,
  text,
  type Idea,
  type Suggestion,
  relatedService,
} from './model';
import type { ServiceModule } from '../types';
import { demoCapabilities } from '@/config/demoCapabilities';

export function useSupport(id: string) {
  const caps = useHomeCapabilities();
  const { decisions, queries } = useDecisions([id], !!caps.data?.enabled);
  const j = decisions[0];
  const allowed = !!(caps.data && (!caps.data.enabled || (j && !j.optedOut)));
  return {
    enabled: allowed && demoCapabilities.opportunityRefresh,
    advice: allowed && !!j?.flags.assistance,
    help: j?.flags.help,
    offer: j?.flags.help ? matching(j.offers, 'Business analyst')[0] : undefined,
    loading: caps.isLoading || queries[0]?.isLoading,
  };
}
export type SupportInfo = ReturnType<typeof useSupport>;
type Props = { id: string; code?: string; support: SupportInfo };
export function ExpertLink({ id, code, support }: Props) {
  return (
    <Row
      href={route(id, 'help', code)}
      icon={<IconUsers size={19} />}
      title={code ? 'Talk to a specialist' : 'Ask a business analyst'}
      hint={
        support.offer
          ? 'Business analyst · ' + estimate(support.offer)
          : support.help
            ? 'Compare options and estimates'
            : 'Explore services'
      }
    />
  );
}
export function Services({ items, modules,productId,code }: { items: Suggestion[]; modules: ServiceModule[]; productId?:string;code?:string|undefined }) {
  return (
    <>
      {items.map((s, i) => {
        const m = relatedService(s, modules);
        return (
          <Box key={i} mt={1.2}>
            <Typography fontWeight={600}>
              {m?.name || text(s.moduleName) || s.moduleCode}
            </Typography>
            {[
              text(s.reason),
              text(s.expectedOutcome) || m?.ownerOutcome,
              ...(s.evidenceBasis || []).map(text),
            ].map((x, k) =>
              x ? (
                <Typography key={k} color="text.secondary">
                  {x}
                </Typography>
              ) : null
            )}
            <Typography variant="body2">
              {[
                s.priority && formatLabel(s.priority),
                s.categorySlug,
                confidence(s.confidence),
                m?.priceRange,
                m?.timelineRange,
              ]
                .filter(Boolean)
                .join(' · ')}
            </Typography>
            {productId&&m&&<Button component={Link} href={serviceUrl(productId,'detail',{serviceId:m.id,source:'analysis',...(code?{opportunity:code}:{})})}>View service</Button>}
          </Box>
        );
      })}
    </>
  );
}
export function Help({
  id,
  code,
  support,
  item,
  modules,
}: { item?: Idea | undefined; modules: ServiceModule[] } & Props) {
  const services = item?.recommendedServiceModules || [];
  const offers =
    '/products/' +
    id +
    '/journey?step=help&from=opportunity' +
    (code ? '&opportunity=' + encodeURIComponent(code) : '');
  const catalog = '/products/' + id + '?tab=services&view=browse';
  return (
    <ReviewPage
      parent={route(id, code ? 'opportunity' : 'opportunities', code)}
      back={code ? 'Opportunity' : 'AI opportunities'}
      title="Expert help"
      sub={item ? title(item) : 'Compare ways to save time before investing in AI.'}
    >
      <Split
        aside={
          <>
            <Typography variant="h4">
              {services.length ? 'Related services' : 'Prefer to do it yourself?'}
            </Typography>
            <Services items={services} modules={modules} productId={id} code={code} />
            {support.help && (
              <Row icon={<IconBriefcase size={19} />} title="Browse services" href={catalog} />
            )}
            <Row
              icon={<IconListCheck size={19} />}
              title="Plan it myself"
              href={route(id, 'plan', code)}
            />
          </>
        }
      >
        {support.offer ? (
          <OfferSummary offer={support.offer} />
        ) : (
          <Typography>
            {support.help
              ? 'No current analyst estimate. Check other roles for availability and cost.'
              : 'No specialist estimate is available for this product. The service catalog lists available options.'}
          </Typography>
        )}
        {support.help && (
          <>
            <Typography variant="h4">What to share</Typography>
            <Typography>
              Describe the task, how often it comes up and what you want to improve. Review the
              request before sending anything.
            </Typography>
          </>
        )}
        <Next href={support.help ? offers : catalog}>
          {support.help ? 'Choose specialist & preview request' : 'Browse services'}
        </Next>
      </Split>
    </ReviewPage>
  );
}
