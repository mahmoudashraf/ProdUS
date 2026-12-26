'use client';
import { useState } from 'react';
import { Alert, Button, LinearProgress, Stack } from '@mui/material';
import { useSearchParams, useRouter } from 'next/navigation';
import type { AiJourneyView } from './ownerWorkspaceJourneyConfig';
import type { ProductProfile, ServiceModule } from './types';
import { useAnalysis } from './opportunities/useAnalysis';
import { Library } from './opportunities/Library';
import { Home } from './opportunities/Home';
import { Report } from './opportunities/Report';
import { Detail } from './opportunities/Details';
import { Help, ExpertLink, useSupport } from './opportunities/Support';
import { Plan } from './opportunities/Plan';
import { Discover, Unavailable } from './opportunities/Discover';
import { Compare } from './opportunities/Compare';
import { Advice } from './opportunities/Advice';
import { route, savedItems, findItem, title, firstStep } from './opportunities/model';
import { ReviewPage } from './technical/ReviewLayout';

export default function OwnerProductAiOpportunityPanel({
  product,
  view,
  modules,
}: {
  product: ProductProfile;
  view: AiJourneyView;
  modules: ServiceModule[];
}) {
  const { id } = product;
  const router = useRouter();
  const params = useSearchParams();
  const code = params?.get('opportunity') || '';
  const source = params?.get('sourceView') || '';
  const review = useAnalysis(product);
  const support = useSupport(id);
  const [answer, setAnswer] = useState({ code: '', value: '' });
  const ctx = review.saved.data;
  if (review.saved.isError || (ctx && ctx.product.id !== id))
    return (
      <ReviewPage title="AI opportunities" parent={'/products/' + id} back="Product Details">
        <Alert
          severity="warning"
          action={<Button onClick={() => void review.saved.refetch()}>Retry</Button>}
        >
          Saved opportunities could not be loaded.
        </Alert>
      </ReviewPage>
    );
  if (!ctx || support.loading || (view === 'plan' && !review.notes.ready && !review.notes.error))
    return <LinearProgress aria-label="Loading opportunities" />;
  const { enabled } = support;
  const props = { ctx, review, enabled, support };
  const item = findItem(savedItems(ctx), code);
  const step = review.notes.steps.find(s => s.key === code);
  if (!item && (code || view === 'opportunity' || view === 'advice') && !(view === 'plan' && step))
    return (
      <ReviewPage title="Opportunity unavailable" parent={route(id)} back="AI opportunities">
        <Alert severity="info">This opportunity is no longer on the saved list.</Alert>
      </ReviewPage>
    );
  if (view === 'details' || view === 'loomai')
    return <Report ctx={ctx} modules={modules} fromHistory={source === 'history'} />;
  if (view === 'history' || view === 'manual' || view === 'saved')
    return <Library {...props} view={view} />;
  if (view === 'opportunity' && item)
    return (
      <Detail
        {...props}
        code={code}
        item={item}
        modules={modules}
        step={step?.task}
        source={source}
      />
    );
  if (view === 'help')
    return <Help id={id} item={item} code={code} support={support} modules={modules} />;
  if (view === 'plan')
    return (
      <Plan
        key={code}
        id={id}
        itemKey={code}
        notes={review.notes}
        name={item ? title(item) : step?.name || product.name}
        initial={
          source === 'advice' && answer.code === code
            ? answer.value
            : (step?.task ?? (item ? firstStep(item) : undefined))
        }
        fromPlan={source === 'actions'}
        help={<ExpertLink id={id} code={code} support={support} />}
      />
    );
  if (view === 'advice' && item)
    return support.advice ? (
      <Advice
        key={code}
        item={item}
        code={code}
        product={product}
        support={support}
        useAnswer={value => {
          setAnswer({ code, value });
          router.push(route(id, 'plan', code, 'advice'));
        }}
      />
    ) : (
      <Unavailable id={id} retry={false} reason="AI advice is off for this product." />
    );
  if (view === 'refresh' || view === 'refresh-review') {
    if (!enabled)
      return (
        <Unavailable id={id} retry={false} reason="New AI analysis is off for this product." />
      );
    return view === 'refresh' || review.analyze.isPending ? (
      <Discover ctx={ctx} review={review} />
    ) : (
      <Compare ctx={ctx} review={review} />
    );
  }
  return (
    <Stack spacing={2}>
      {review.notice && (
        <Alert severity="info" data-testid="ai-opportunity-accepted">
          {review.notice}
        </Alert>
      )}
      <Home {...props} />
    </Stack>
  );
}
