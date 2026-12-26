import { Sources } from './Sources';
import Link from 'next/link';
import { Alert, Box, Button, Checkbox, Stack, Typography } from '@mui/material';
import { ReviewPage, Split } from '../technical/ReviewLayout';
import {
  collectAiServiceRecommendations,
  emptyAiOpportunitySelection,
  matchingIdeaIndex,
  serviceRecommendationKey,
  useCaseKey,
  type AiOpportunitySelectionState,
} from '../ownerProductAiOpportunityModel';
import { size, type Review } from './useAnalysis';
import {
  confidence,
  date,
  isUsable,
  lines,
  route,
  savedItems,
  shortLabel,
  text,
  title,
  value,
  type Saved,
} from './model';
import { Unavailable } from './Discover';
import { IdeaInfo, List } from './Details';

export function Compare({ ctx, review }: { ctx: Saved; review: Review }) {
  const id = ctx.product.id;
  const { result, all, selection, select, valid, expired, stale, missing, accept } = review;
  if (!result || !isUsable(result))
    return (
      <Unavailable
        id={id}
        retry
        reason={
          !result
            ? 'No analysis waiting for review'
            : text(result.fallbackReason) || 'LoomAI did not return a usable analysis.'
        }
      />
    );
  const n = size(selection),
    total = size(all);
  const report = result.aiOpportunityReport?.live ? result.aiOpportunityReport : undefined;
  const services = collectAiServiceRecommendations(result);
  const busy = accept.isPending;
  const check = (group: keyof AiOpportunitySelectionState, key: string, label: string) => {
    const list = selection[group];
    return (
      <Checkbox
        sx={{ p: 1.1, alignSelf: 'flex-start' }}
        checked={list.includes(key)}
        inputProps={{ 'aria-label': label }}
        disabled={!valid || busy}
        onChange={e =>
          select({
            ...selection,
            [group]: e.target.checked ? [...list, key] : list.filter(x => x !== key),
          })
        }
      />
    );
  };
  const controls = (
    <Stack spacing={1.5}>
      {accept.isError && (
        <Alert severity="error">
          {accept.error.message === 'changed'
            ? 'Your product changed. Run a new analysis.'
            : 'Unable to confirm the save. Check your saved list before trying again.'}
        </Alert>
      )}
      {valid && total > 0 ? (
        <Button
          variant="contained"
          data-testid="accept-ai-opportunity-selection"
          disabled={busy || !n}
          sx={{ minHeight: 44 }}
          onClick={() => accept.mutate()}
        >
          {busy ? 'Saving…' : 'Save ' + (n || 'selected') + (n === 1 ? ' change' : ' changes')}
        </Button>
      ) : (
        <Button component={Link} href={route(id, 'refresh')}>
          Review inputs and retry
        </Button>
      )}
      <Button component={Link} href={route(id)}>
        {valid && total ? 'Decide later' : 'Back to opportunities'}
      </Button>
    </Stack>
  );
  return (
    <ReviewPage
      parent={route(id)}
      back="AI opportunities"
      title="Review suggestions"
      sub="Only selected changes will be saved."
    >
      {!valid && (
        <Alert severity="warning">
          {missing
            ? 'We could not confirm that AI read every shared file.'
            : expired
              ? 'This analysis has expired.'
              : stale
                ? 'Your product or saved list changed.'
                : 'Unable to save this analysis.'}{' '}
          Review the current brief and try again.
        </Alert>
      )}
      {!total && (
        <Alert severity="info">
          No new suggestions for this goal. Your saved list is unchanged.
        </Alert>
      )}
      {(!report || !result.loomaiIntegrationOverview?.live) && (
        <Alert severity="info">
          {!report
            ? 'No opportunity report was returned.'
            : 'No new LoomAI integration details were returned.'}
        </Alert>
      )}
      <Split
        aside={
          <>
            <Typography variant="h4">After saving</Typography>
            <Typography color="text.secondary">
              Your other opportunities stay put. Services are recommendations only. No workspace is
              created.
            </Typography>
            <Typography color="text.secondary">
              This review can be saved once. A read-only summary stays in this tab.
            </Typography>
            <Box sx={{ display: { xs: 'none', md: 'block' } }}>{controls}</Box>
            <Typography variant="body2">
              {report?.provider === 'LOCAL_PREVIEW' ? 'Sample analysis' : 'LoomAI analysis'} ·
              Expires {date(result.intent.expiresAt)}
            </Typography>
            <Sources result={result} />
          </>
        }
      >
        {!!total && (
          <Stack direction="row" justifyContent="space-between" alignItems="center">
            <Typography fontWeight={600} aria-live="polite">
              {n} of {total} selected
            </Typography>
            <Button
              disabled={!valid || busy}
              onClick={() => select(n === total ? emptyAiOpportunitySelection : all)}
            >
              {n === total ? 'Clear selection' : 'Select all'}
            </Button>
          </Stack>
        )}
        <Box>
          {report?.useCases?.map((idea, i) => {
            const before =
              savedItems(ctx)[matchingIdeaIndex(savedItems(ctx), report.useCases || [], idea)];
            return (
              <Stack key={i} direction="row" gap={1} py={1.6} borderTop={1} borderColor="divider">
                {check('useCaseKeys', useCaseKey(idea, i), title(idea))}
                <Stack gap={0.65} minWidth={0}>
                  <Typography
                    fontWeight={600}
                    color={before ? 'secondary.dark' : 'success.dark'}
                    variant="body2"
                  >
                    {before ? 'Suggested update' : 'New opportunity'}
                  </Typography>
                  <Typography variant="h5">{title(idea)}</Typography>
                  {before && (
                    <Typography variant="body2" color="text.secondary">
                      Currently: {value(before) || title(before)}
                    </Typography>
                  )}
                  <Typography>{value(idea)}</Typography>
                  <Box component="details">
                    <summary>How it works & why</summary>
                    <List
                      label="Workflow and value"
                      items={lines([idea.workflow || '', idea.businessValue || ''])}
                    />
                    <List
                      label="LoomAI fit"
                      items={lines([shortLabel(idea) || '', idea.integrationPattern || ''])}
                    />
                    <List label="Evidence" items={lines(idea.evidenceBasis)} />
                    <IdeaInfo item={idea} />
                  </Box>
                </Stack>
              </Stack>
            );
          })}
        </Box>
        {(['serviceModuleKeys', 'scannerFocus', 'nextSteps'] as const).map(
          (group, i) =>
            all[group].length > 0 && (
              <Box key={group} component="details">
                <summary>
                  {['Suggested services', 'Checks to consider', 'Next steps'][i]} (
                  {selection[group].length}/{all[group].length})
                </summary>
                {all[group].map(key => {
                  const s =
                    group === 'serviceModuleKeys'
                      ? services.find(m => serviceRecommendationKey(m) === key)
                      : undefined;
                  const label = s?.moduleName || key;
                  return (
                    <Stack
                      component="label"
                      key={key}
                      direction="row"
                      py={1}
                      gap={1}
                      alignItems="center"
                    >
                      {check(group, key, label)}
                      <Box>
                        <Typography fontWeight={600}>{label}</Typography>
                        {s && (
                          <Typography color="text.secondary">
                            {lines(
                              [
                                s.reason || '',
                                s.expectedOutcome || '',
                                s.priority || '',
                                s.categorySlug || '',
                                confidence(s.confidence),
                              ],
                              s.evidenceBasis
                            ).join(' ')}
                          </Typography>
                        )}
                      </Box>
                    </Stack>
                  );
                })}
              </Box>
            )
        )}
        <Box sx={{ display: { md: 'none' } }}>{controls}</Box>
      </Split>
    </ReviewPage>
  );
}
