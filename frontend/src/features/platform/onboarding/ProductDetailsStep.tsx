'use client';

import { AutoAwesomeOutlined, ArrowBack, GitHub } from '@mui/icons-material';
import { Box, Alert, Button, Stack, Typography } from '@mui/material';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';

import { demoCapabilities } from '@/config/demoCapabilities';

import { deleteJson, getJson } from '../api';
import { QueryState } from '../PlatformComponents';
import { ProductAnalysisProgress } from '../ProductAnalysisProgress';
import ProductCreationReviewPanel from '../ProductCreationReviewPanel';
import { ProductIntakeFrontDoor } from '../ProductIntakeFrontDoor';
import ProductOnboardingAnalysisResultPanel from '../ProductOnboardingAnalysisResultPanel';
import ProductOnboardingManualProfilePanel from '../ProductOnboardingManualProfilePanel';
import type { ProductizationCart } from '../types';
import {
  analysisModeOptions,
  useProductOnboardingWizardState,
  type IdeaLink,
} from '../useProductOnboardingWizardState';

import type { VerifiedRepository } from './ConnectRepository';

export default function ProductDetailsStep({
  repository,
  idea,
  step,
  go,
}: {
  repository: VerifiedRepository;
  idea: IdeaLink | undefined;
  step: string;
  go: (step: string, replace?: boolean) => void;
}) {
  const queryClient = useQueryClient();
  const state = useProductOnboardingWizardState(repository, idea);
  const {
    form,
    aiBusy,
    aiBrief,
    aiAnalysis,
    aiDocumentFiles,
    analyzeProductWithAI,
    createProduct,
    createProductFromAIAction,
  } = state;
  const cart = useQuery({
    queryKey: ['productization-cart'],
    queryFn: () => getJson<ProductizationCart>('/productization-cart/current'),
  });
  const draft = cart.data?.productProfile ? undefined : cart.data;
  const remove = useMutation({
    mutationFn: (id: string) =>
      deleteJson<ProductizationCart>('/productization-cart/services/' + id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['productization-cart'] }),
  });
  const busy = createProduct.isPending || aiBusy;
  const confirm = step === 'review';
  const analyze = demoCapabilities.productAnalysis && (step === 'analyze' || step === 'ai-review');
  const result = analyze && step === 'ai-review' && aiAnalysis;
  const back = analyze ? 'details' : 'setup';
  const run = () =>
    analyzeProductWithAI.mutate(undefined, { onSuccess: () => go('ai-review', true) });
  const inputs = {
    analysisMode: state.analysisMode,
    analysisModeOptions,
    brief: aiBrief,
    selectedDocumentCount: state.selectedAiDocumentCount,
    onBriefChange: (v: string) => {
      state.setAiBrief(v);
      state.resetAiAnalysis();
    },
    onProductNameChange: (v: string) => form.setValue('name', v),
    onProductUrlChange: (v: string) => form.setValue('productUrl', v),
    onAnalysisModeChange: (mode: typeof state.analysisMode) => {
      state.setAnalysisMode(mode);
      state.resetAiAnalysis();
    },
    onToggleDocument: state.updateAiDocumentShare,
    onRemoveDocument: state.removeAiDocumentFile,
  };
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [step]);
  return (
    <Stack spacing={2.5} sx={{ maxWidth: analyze ? 1140 : 820, overflowWrap: 'anywhere' }}>
      {!confirm && (
        <Box>
          <Button
            startIcon={<ArrowBack />}
            disabled={busy}
            onClick={() => {
              if (analyze && aiAnalysis) state.resetAiAnalysis();
              go(back);
            }}
          >
            {back === 'details' ? 'Back to details' : 'Change repository'}
          </Button>
        </Box>
      )}
      <Stack spacing={1}>
        <Typography variant="body2" color="text.secondary">
          Step {confirm ? '3' : '2'} of 3
        </Typography>
        <Typography component="h1" variant="h2">
          {confirm ? 'Confirm your product' : analyze ? 'Product analysis' : 'Review your product'}
        </Typography>
        <Stack direction="row" alignItems="center" gap={1}>
          <GitHub fontSize="small" />
          <Typography variant="body1">
            {repository.name} · {repository.branch} · {repository.revision.slice(0, 7)}
          </Typography>
        </Stack>
        {idea && (
          <Typography color="text.secondary">
            Your idea, business review and saved notes will move to this product.
          </Typography>
        )}
      </Stack>
      <QueryState
        isLoading={createProduct.isPending || createProductFromAIAction.isPending}
        error={
          createProduct.error ||
          createProductFromAIAction.error ||
          analyzeProductWithAI.error ||
          remove.error
        }
      />
      {cart.isError && (
        <Alert severity="warning">
          Draft services could not be loaded. Your saved plan is unchanged.
        </Alert>
      )}
      {analyzeProductWithAI.isPending && (
        <ProductAnalysisProgress
          modeLabel={state.fullAnalysisMode ? 'Full analysis' : 'AI opportunities'}
        />
      )}
      {result ? (
        <ProductOnboardingAnalysisResultPanel
          {...inputs}
          actionError={createProductFromAIAction.error}
          aiBusy={aiBusy}
          analysis={result}
          documents={aiDocumentFiles}
          isAnalyzing={analyzeProductWithAI.isPending}
          isCreatingFromAi={createProductFromAIAction.isPending}
          profile={form.values}
          requestContext={state.analysisChatContext()}
          reviewedServiceRecommendations={state.reviewedServiceRecommendations}
          selectedServiceCodes={state.selectedServiceCodes}
          onAddFiles={state.addAiDocumentFiles}
          onCreateWithAiAction={() => go('details')}
          onMoveServiceRecommendation={state.moveServiceRecommendation}
          onRunAnalysis={run}
          onToggleServiceRecommendation={state.toggleServiceRecommendation}
        />
      ) : analyze ? (
        <ProductIntakeFrontDoor
          {...inputs}
          productName={form.values.name}
          productUrl={form.values.productUrl}
          repositoryUrl={form.values.repositoryUrl}
          documents={aiDocumentFiles.map(d => ({
            name: d.file.name,
            size: d.file.size,
            shareWithAi: d.shareWithAi,
          }))}
          isBusy={aiBusy}
          onFileInput={e => {
            state.addAiDocumentFiles(Array.from(e.target.files || []));
            e.target.value = '';
          }}
          onAnalyze={run}
        />
      ) : confirm ? (
        <ProductCreationReviewPanel
          cart={draft}
          isCreating={busy}
          isRemovingService={remove.isPending}
          values={form.values}
          onBackToProfile={() => go('details')}
          onChangeServices={() => state.router.push('/services?view=templates')}
          onCreate={form.handleSubmit(() =>
            aiAnalysis ? createProductFromAIAction.mutate() : createProduct.mutate()
          )}
          onRemoveService={id => remove.mutate(id)}
        />
      ) : (
        <>
          <Stack
            direction={{ xs: 'column', sm: 'row' }}
            justifyContent="space-between"
            gap={1.5}
            alignItems={{ sm: 'center' }}
          >
            <Typography color="text.secondary">
              {aiAnalysis?.aiApplied
                ? 'Check the AI suggestions and edit any details.'
                : 'We used the details available on GitHub. Fill in anything missing.'}
            </Typography>
            {demoCapabilities.productAnalysis && (
              <Button
                sx={{ flexShrink: 0, alignSelf: 'flex-start' }}
                startIcon={<AutoAwesomeOutlined />}
                onClick={() => {
                  if (!aiAnalysis)
                    state.setAiBrief(
                      form.values.summary || 'Describe this product using the repository details.'
                    );
                  go(aiAnalysis ? 'ai-review' : 'analyze');
                }}
              >
                {aiAnalysis ? 'Review AI suggestions' : 'Draft with LoomAI'}
              </Button>
            )}
          </Stack>
          <ProductOnboardingManualProfilePanel
            values={form.values}
            isCreating={busy}
            onValueChange={form.setValue}
            onSubmit={form.handleSubmit(() => go('review'))}
          />
        </>
      )}
      {aiAnalysis && !analyze && (
        <Stack spacing={1} alignItems="flex-start">
          <Typography>
            {aiAnalysis.aiApplied ? 'AI suggestions' : 'Owner details only'} ·{' '}
            {state.selectedServiceCodes.length} services selected for your draft ·{' '}
            {aiDocumentFiles.length} attachments
          </Typography>
          <Button
            disabled={busy}
            onClick={() => {
              state.resetAiAnalysis();
              go('details');
            }}
          >
            Keep details without suggestions or attachments
          </Button>
        </Stack>
      )}
    </Stack>
  );
}
