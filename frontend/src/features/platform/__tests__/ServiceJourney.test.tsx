import { fireEvent, render, screen } from '@testing-library/react';
import type {
  ProductDiagnosis,
  ProductizationCart,
  ScannerRiskThread,
  ServiceModule,
} from '../types';
import type { Saved } from '../opportunities/model';
import { pages, searchCatalog, serviceUrl, suggestions } from '../services/model';
import { Reply } from '../journey/Reply';
import { consultationTotals } from '../journey/ConsultationTotals';
import type { Brief, Journey, Offer } from '../journey/journey';

const service = {
  id: 'capacity',
  name: 'Capacity review',
  stableCode: 'scale.load_testing',
  category: { id: 'scale' },
  active: true,
  visible: true,
  suggestedTeamRoles: 'Performance engineer',
} as ServiceModule;
const risk = {
  id: 'r',
  productProfileId: 'p',
  title: 'Slow bookings',
  currentState: 'NEW',
  severity: 'HIGH',
  recommendedModule: service,
} as ScannerRiskThread;
const saved = {
  product: { id: 'p' },
  hasAcceptedContext: true,
  aiOpportunityReport: {
    live: true,
    useCases: [
      {
        title: 'Check peak requests',
        recommendedServiceModules: [{ moduleCode: service.stableCode }],
      },
    ],
  },
} as Saved;
test('one service links back to all of its reasons, distinguishing AI from mapped work', () => {
  const rows = suggestions('p', [service], [risk, risk], saved);
  expect(rows).toHaveLength(1);
  expect(rows[0]?.reasons.map(r => r.source)).toEqual(['Technical review', 'Saved AI opportunity']);
  expect(rows[0]?.reasons[0]?.href).toContain('finding=r');
  expect(rows[0]?.reasons[1]?.href).toContain('opportunity=');
  expect(
    suggestions('p', [service], [], {
      ...saved,
      aiOpportunityReport: { ...saved.aiOpportunityReport, live: false },
    })[0]?.reasons[0]?.source
  ).toBe('Saved opportunity');
});
test('exclude inaccessible, resolved, assigned, rejected and unrelated suggestions', () => {
  const rows = suggestions(
    'p',
    [service],
    [
      { ...risk, currentState: 'ACCEPTED_RISK' },
      { ...risk, currentState: 'FIXED_BY_LATEST_SCAN' },
      { ...risk, currentState: 'FALSE_POSITIVE' },
      { ...risk, workspaceId: 'w' },
      { ...risk, productProfileId: 'other' },
    ],
    { ...saved, hasAcceptedContext: false }
  );
  expect(rows).toEqual([]);
  expect(suggestions('p', [{ ...service, visible: false }], [risk], saved)).toEqual([]);
  expect(
    suggestions('p', [service], [], {
      ...saved,
      aiOpportunityReport: {
        recommendedServiceModules: [{ moduleCode: 'scale.load_testing', accepted: false }],
      },
    })
  ).toEqual([]);
  expect(suggestions('other', [service], [risk], saved)).toEqual([]);
});
test('stage, draft requirements and manual assessment are not passed off as AI findings', () => {
  const diagnosis = {
    productId: 'p',
    status: 'READY',
    diagnosisSource: 'MANUAL_DETERMINISTIC',
    findings: [{ title: 'Confirm volume', status: 'OPEN', recommendedModuleId: 'capacity' }],
  } as ProductDiagnosis;
  const cart = {
    status: 'DRAFT',
    productProfile: { id: 'p' },
    startReadiness: {
      gaps: [{ title: 'Cover peak load', blocking: true, serviceModule: service }],
    },
  } as ProductizationCart;
  const reasons = suggestions('p', [service], [], undefined, diagnosis, cart)[0]?.reasons;
  expect(reasons?.map(r => r.source)).toEqual(['Required for your draft', 'Product assessment']);
  expect(
    suggestions('p', [service], [], undefined, {
      ...diagnosis,
      diagnosisSource: 'SCANNER_READINESS',
    })
  ).toEqual([]);
  expect(suggestions('other', [service], [], undefined, diagnosis, cart)).toEqual([]);
  const stage = { ...service, stableCode: 'validation.product_readiness' };
  expect(
    suggestions('p', [stage], [], undefined, undefined, undefined, 'PROTOTYPE')[0]?.reasons[0]
      ?.source
  ).toMatch(/Product stage/);
});
test('direct search supports role, category and stable paging without a review', () => {
  const modules = [{ ...service, active: false }, service];
  expect(searchCatalog(modules, 'ENGINEER review', 'scale')).toEqual([service]);
  expect(searchCatalog(modules, 'review', 'another')).toEqual([]);
  expect(pages([1, 2, 3], '999', 2)).toEqual({ items: [3], index: 2, count: 2 });
  expect(pages([], 'oops').index).toBe(1);
  expect(serviceUrl('a/b', 'browse', { search: 'a & b' })).toBe(
    '/products/a%2Fb?tab=services&view=browse&search=a+%26+b'
  );
});

const offer = {
  name: 'Ali',
  recipient: 'e',
  currency: 'USD',
  revision: 1,
  valid: '2099-01-01',
  basis: 'fixed',
  min: 3000,
  max: 3000,
  availability: 'AVAILABLE',
} as Offer;
const j = { entries: [], offers: [offer] } as unknown as Journey;
const quote = {
  valid: '2099-01-01',
  due: '2099-01-01',
  total: 4500,
  scope: 'Performance review',
  currency: 'USD',
};
const brief: Brief = {
  id: 'b',
  state: 'quoted',
  version: 1,
  recipient: 'e',
  brief: {
    mode: 'review',
    question: 'Peak times?',
    output: 'Report',
    due: '2099-01-01',
    offer,
    ceiling: 5000,
  },
  quote,
};
test('requires agreement to the actual quote and counts the price only once', () => {
  const save = jest.fn();
  render(<Reply j={j} busy={false} brief={brief} save={save} />);
  const agree = screen.getByRole('button', { name: 'Agree to this quote' });
  fireEvent.click(agree);
  expect(save).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('checkbox'));
  fireEvent.click(agree);
  expect(save).toHaveBeenCalledWith(
    'response',
    expect.objectContaining({ id: 'b', version: 1, action: 'accept-quote' }),
    'responses'
  );
  expect(
    consultationTotals([
      brief,
      brief,
      { ...brief, id: 'old', quote: { ...quote, valid: '2000-01-01' } },
    ]).get('USD')
  ).toEqual({ min: 4500, max: 4500, unknown: 0, agreed: 0 });
});
test.each([{ valid: '2020-01-01' }, { currency: 'EUR' }, { total: 8000 }])(
  'an invalid quote cannot be accepted: %o',
  change => {
    render(
      <Reply
        j={j}
        busy={false}
        brief={{ ...brief, quote: { ...quote, ...change } }}
        save={jest.fn()}
      />
    );
    expect(screen.queryByRole('checkbox')).toBeNull();
    expect((screen.getByText('Agree to this quote') as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText('Request a revision')).toBeTruthy();
  }
);
