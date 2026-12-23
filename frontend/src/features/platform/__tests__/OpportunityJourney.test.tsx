import { render, screen, fireEvent } from '@testing-library/react';
import { useState } from 'react';
import {
  buildAiOpportunityAcceptancePayload as build,
  defaultAiOpportunitySelection as all,
  emptyAiOpportunitySelection as empty,
  useCaseKey,
} from '../ownerProductAiOpportunityModel';
import {
  analysisForm,
  basis,
  findItem,
  itemKey,
  proofMissing,
  isOutdated,
  type Analysis,
  type Saved,
} from '../opportunities/model';
import { Compare } from '../opportunities/Compare';
import type { Review } from '../opportunities/useAnalysis';

jest.mock('next/navigation', () => ({
  useRouter: () => ({}),
  useSearchParams: () => new URLSearchParams(),
}));
const service = { moduleCode: 'workflow', moduleName: 'Workflow review' };
const ideas = [
  { title: 'Reply drafts', userValue: 'Less typing', recommendedServiceModules: [service] },
  { title: 'Simplify setup' },
];
const ctx = {
  product: { id: 'studio', summary: 'Take bookings' },
  hasAcceptedContext: true,
  aiOpportunityReport: { live: true, useCases: ideas },
  recommendedServiceModules: [service, { moduleCode: 'skipped', accepted: false }],
  scannerFocusAreas: ['Customer access'],
  suggestedNextSteps: ['Check a policy'],
} as Saved;
const update = {
  title: ' Reply   drafts ',
  userValue: 'Review deposits',
  recommendedServiceModules: [{ moduleCode: 'policies' }],
};
const additional = { title: 'Suggest times' };
const analysis = {
  analysisMode: 'AI_OPPORTUNITIES',
  intent: {
    id: 'a',
    status: 'READY_FOR_ACTION',
    expiresAt: new Date(Date.now() + 60000).toISOString(),
  },
  analysis: {},
  aiSharedDocuments: [],
  attachments: [],
  aiOpportunityReport: {
    useCases: [update, additional],
    live: true,
    scannerFocusAreas: ['Quality'],
  },
  loomaiIntegrationOverview: { live: true, implementationSteps: ['Try a sample'] },
} as unknown as Analysis;
it('keeps approved opportunities and service links without accepting unchecked items', () => {
  const b = build(analysis, { ...empty, useCaseKeys: [useCaseKey(update, 0)] }, ctx);
  expect(b.aiOpportunityReport).toMatchObject({
    useCases: [{ userValue: 'Review deposits', recommendedServiceModules: [service] }, ideas[1]],
  });
  expect(b.recommendedServiceModules).toMatchObject([service]);
  expect(b.scannerFocusAreas).toEqual(['Customer access']);
  expect(b.suggestedNextSteps).toEqual(['Check a policy']);
  expect(b.loomaiIntegrationOverview).toMatchObject({ implementationSteps: [] });
  expect(ideas[0]?.userValue).toBe('Less typing');
});
it('keeps duplicate titles distinct instead of overwriting the wrong suggestion', () => {
  const result = { ...analysis, aiOpportunityReport: { live: true, useCases: [update, update] } };
  expect(build(result, all(result), ctx).aiOpportunityReport).toMatchObject({
    useCases: [...ideas, update, update],
  });
});
it('accepts all live categories without losing prior checks', () => {
  const b = build(analysis, all(analysis), ctx);
  expect(b.aiOpportunityReport).toMatchObject({
    useCases: [update, ideas[1], additional].map(x => ({ title: x?.title })),
  });
  expect(b.scannerFocusAreas).toEqual(['Customer access', 'Quality']);
  expect(b.suggestedNextSteps).toEqual(['Check a policy', 'Try a sample']);
  expect(b.recommendedServiceModules).toMatchObject([service, { moduleCode: 'policies' }]);
});
it('ignores failed opportunity content even when the integration overview succeeded', () => {
  const result = {
    ...analysis,
    aiOpportunityReport: { ...analysis.aiOpportunityReport, live: false },
  };
  expect(all(result).useCaseKeys).toEqual([]);
  expect(build(result, all(result), ctx).aiOpportunityReport).toEqual(ctx.aiOpportunityReport);
});
it('retains deep links after reorder and detects changed briefs and expired reviews', () => {
  const key = itemKey(ideas[0]!, 0, ideas);
  expect(findItem([...ideas].reverse(), key)).toBe(ideas[0]);
  expect(basis({ ...ctx.product, summary: 'Updated' }, ctx)).not.toEqual(basis(ctx.product, ctx));
  expect(isOutdated({ ...analysis, intent: { ...analysis.intent, expiresAt: '2020-01-01' } })).toBe(
    true
  );
});
it('sends only checked file indexes and prevents approval with missing proof', () => {
  const form = analysisForm(
    'support',
    'notes',
    ['one', 'two'].map((name, i) => ({ file: new File([''], name), shared: i === 1 }))
  );
  expect(form.getAll('files')).toHaveLength(2);
  expect(form.getAll('aiSharedFileIndexes')).toEqual(['1']);
  expect(
    proofMissing({
      ...analysis,
      blockUnprovenAiDocumentUsage: true,
      aiSharedDocuments: [{ fileName: 'two' } as Analysis['aiSharedDocuments'][number]],
    })
  ).toBe(true);
});
it('shows each change immediately and supports clear, select all and individual approval', () => {
  const submit = jest.fn();
  function Screen() {
    const [selection, select] = useState(empty);
    return (
      <Compare
        ctx={ctx}
        review={
          {
            result: analysis,
            selection,
            select,
            all: all(analysis),
            valid: true,
            accept: { mutate: submit },
          } as unknown as Review
        }
      />
    );
  }
  render(<Screen />);
  fireEvent.click(screen.getByText('Select all'));
  expect(screen.getByText('5 of 5 selected')).toBeInTheDocument();
  fireEvent.click(screen.getByText('Clear selection'));
  expect(screen.getByText('0 of 5 selected')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('checkbox', { name: 'Suggest times' }));
  expect(screen.getByText('1 of 5 selected')).toBeInTheDocument();
  fireEvent.click(screen.getAllByText('Save 1 change')[0]!);
  expect(submit).toHaveBeenCalledTimes(1);
});
