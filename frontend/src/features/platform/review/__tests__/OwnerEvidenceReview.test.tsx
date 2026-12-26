import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { deleteJson, getJson, postJson } from '../../api';
import OwnerEvidenceReview from '../OwnerEvidenceReview';
import { reviewProgress, type ReviewArea, type ReviewReport, type SourceUpdate } from '../reviewModel';

jest.mock('../../api', () => ({ getJson: jest.fn(), postJson: jest.fn(), deleteJson: jest.fn() }));
const get = jest.mocked(getJson);
const post = jest.mocked(postJson);
const expiresAt = Date.now() + 3600000;
const options = {
  available: true,
  choices: ['Bookings', 'Invoices'].map((title, index) => ({
    evidenceId: 'id' + index,
    scanId: 'scan',
    scanDate: '2026-12-19T01:00:00',
    title,
    severity: 'HIGH',
    confidence: 'HIGH',
  })),
  recent: [],
};
const report: ReviewReport = {
  ref: 'approved',
  productId: 'product',
  scanId: 'scan',
  started: true,
  jobState: 'completed',
  expiresAt,
  deadline: null,
  revision: 2,
  evidenceIds: ['id0'],
  evidence: { a: 'id0' },
  outcome: null,
  timeline: [
    {
      type: 'proposal',
      cursor: '1',
      proposalId: 'p',
      revision: 1,
      status: 'provisional',
      summary: 'First draft',
    },
    {
      type: 'proposal',
      cursor: '2',
      proposalId: 'p',
      revision: 2,
      status: 'revised',
      summary: 'Updated advice',
      evidenceRefs: ['a'],
    },
  ],
};
function show(enabled = true) {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <OwnerEvidenceReview productId="product" enabled={enabled} loading={false} />
    </QueryClientProvider>
  );
}

beforeEach(() => {
  get.mockReset();
  post.mockReset();
  Object.defineProperty(crypto, 'randomUUID', {
    configurable: true,
    value: jest.fn().mockReturnValueOnce('request-key').mockReturnValue('new-key'),
  });
});

test('no review API request when disabled', () => {
  show(false);
  expect(get).not.toHaveBeenCalled();
  expect(post).not.toHaveBeenCalled();
});

test('a GitHub list failure does not interrupt saved findings or their selection', async () => {
  let failed = true;
  get.mockImplementation(async url => {
    if (!url.includes('/repositories')) return { ...options, ownerEvidence: true };
    if (failed) throw new Error('Unavailable');
    return { enabled: true, repositories: [] };
  });
  show();
  await screen.findByText(/load GitHub repositories/);
  fireEvent.click(screen.getByText('Bookings'));
  failed = false;
  fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
  await screen.findByRole('button', { name: 'Connect GitHub repository' });
  expect(screen.getByRole('checkbox', { name: /Bookings/ })).toBeChecked();
  expect(post).not.toHaveBeenCalled();
});

test('binds consent to the document snapshot and displays each CLI turn before the final', async () => {
  const codexSnapshot = 'a'.repeat(64);
  get.mockResolvedValue({ ...options, syntheticReview: true, codexSnapshot });
  post.mockResolvedValue({
    ...report,
    jobState: 'running',
    codexSnapshot,
    readinessUpdates: [
      'README.md:1 - Release steps missing.',
      'TESTING.md:2 - Check the test command.',
    ],
  });
  show();
  fireEvent.click(await screen.findByText('Bookings'));
  fireEvent.click(screen.getByRole('checkbox', { name: /multi-turn review/ }));
  fireEvent.click(screen.getByRole('button', { name: 'Start AI review' }));
  await screen.findByText('Codex observations');
  expect(post).toHaveBeenCalledWith(
    '/scanner/reviews',
    expect.objectContaining({
      approvedCodexSnapshot: codexSnapshot,
      approveSyntheticReview: true,
      approveReadOnlyReview: true,
    })
  );
  expect(screen.getByText(/README.md:1/)).toBeInTheDocument();
  expect(screen.getByText(/TESTING.md:2/)).toBeInTheDocument();
  expect(screen.queryByText('Review complete')).not.toBeInTheDocument();
});

test('repository review requires its own permission and reports partial coverage by turn', async () => {
  const source = {
    repository: 'example/orders',
    repositoryId: 'repo-pin',
    revision: 'e'.repeat(40),
    files: [],
  };
  const codexSnapshot = 'c'.repeat(64);
  get.mockResolvedValue({ ...options, choices: [], source, codexSnapshot, reservationMicrosPerTurn: 100_000 });
  post.mockResolvedValue({
    ...report,
    source,
    codexSnapshot,
    jobState: 'running',
    evidenceIds: ['repo-pin'],
    sourceUpdates: [
      {
        topic: 'OVERVIEW',
        focus: [1, 2, 3, 4, 5],
        paths: ['src/orders.ts', 'src/items.ts', 'src/cart.ts', 'src/tax.ts', 'src/shipping.ts'],
        reviewedLines: 512,
        eligibleFiles: 324,
        findings: [],
      },
      { topic: 'PERFORMANCE', focus: [], paths: [], findings: [] },
    ],
  });
  show();
  const submit = await screen.findByRole('button', { name: 'Review repository' });
  expect(submit).toBeDisabled();
  fireEvent.click(screen.getByRole('checkbox', { name: /I approve a read-only review/ }));
  fireEvent.click(submit);
  await screen.findByText('Reviewing your code');
  expect(post).toHaveBeenCalledWith(
    '/scanner/reviews',
    expect.objectContaining({
      approveNativeCheckout: true,
      approvedReservationMicros: 300_000,
      evidenceIds: ['repo-pin'],
      approvedSourceRevision: source.revision,
      approvedCodexSnapshot: codexSnapshot,
      scanId: null,
    })
  );
  expect(screen.getByText(/512 lines across 5 of 324 eligible files/)).toBeInTheDocument();
  expect(screen.getByText('2 of 3 checks received')).toBeVisible();
  expect(screen.getByText(/No files cited/)).toBeVisible();
  expect(screen.queryByText(/undefined lines/)).not.toBeInTheDocument();
  expect(screen.getByText('src/shipping.ts')).toBeVisible();
  expect(screen.getByText(/These checks cover only the code Codex read/)).toBeVisible();
  expect(screen.queryByText('Selected files')).not.toBeInTheDocument();
});

test('a completed one-area review counts only the overview and requested area', async () => {
  get
    .mockResolvedValueOnce({ ...options, recent: [{ ref: 'approved', selected: 1, expiresAt }] })
    .mockResolvedValue({
      ...report, outcome: 'completed', jobState: 'completed', reviewAreas: ['RELIABILITY'],
      source: { repository: 'example/orders', repositoryId: 'repo', revision: 'a'.repeat(40), files: [] },
      sourceUpdates: ['OVERVIEW','RELIABILITY'].map(topic => ({
        topic, focus: [1], paths: ['Orders.java'], reviewedLines: 12, eligibleFiles: 4, findings: [],
      })),
      timeline: [{ type: 'final', status: 'completed', summary: 'No new issues were reported.' }],
    });
  show();
  fireEvent.click(await screen.findByText(/1 finding/));
  expect(await screen.findByText('Review complete')).toBeVisible();
  expect(screen.getByText('2 of 2 checks received')).toBeVisible();
  expect(screen.queryByText(/Performance|missed|incomplete/)).not.toBeInTheDocument();
});

const repository = {
  repository: 'example/orders',
  repositoryId: 'id0',
  revision: 'd'.repeat(40),
  files: [],
};
const allAreas: ReviewArea[] = [
  'PERFORMANCE',
  'RELIABILITY',
  'MAINTAINABILITY',
  'DEVOPS',
  'ARCHITECTURE',
  'CONTROLS',
];
const update = (topic: SourceUpdate['topic']): SourceUpdate =>
  topic === 'CONTROLS'
    ? { topic, effectiveness: 'unverified', focus: [], paths: [], findings: [] }
    : { topic, focus: [], paths: [], findings: [] };

async function openSource(result: Partial<ReviewReport>) {
  const saved = { ...report, source: repository, outcome: 'completed', ...result };
  get.mockImplementation(async url => {
    if (url.includes('/repositories')) return { enabled: true, repositories: [] };
    if (url === '/scanner/reviews/approved') return saved;
    return {
      ...options,
      available: false,
      availableAreas: allAreas,
      maxAreas: 6,
      recent: [{ ...saved, mode: 'SOURCE', selected: 1 }],
    };
  });
  show();
  const recent = await screen.findByRole('button', { name: /1 repository/ });
  const history = recent.textContent;
  fireEvent.click(recent);
  await screen.findByText('Codex observations');
  return history;
}

test('a complete repository report counts unique findings and keeps the original summary', async () => {
  const finding = {
    title: 'Slow reports', path: 'report.ts', line: 8, reason: 'Repeated reads',
    impact: 'Delayed reports', recommendation: 'Read once', verify: 'Compare timings',
    service: 'Reports', confidence: 'high', priority: 'high',
  };
  await openSource({
    reviewAreas: ['PERFORMANCE'],
    sourceUpdates: [
      { topic: 'OVERVIEW', focus: [1], findings: [finding] },
      { topic: 'PERFORMANCE', focus: [1], findings: [finding] },
    ],
    timeline: [{ type: 'final', status: 'completed', cursor: '3', summary: 'Proposal F1 recorded.' }],
  });
  expect(screen.getByText(/1 finding to review/)).toBeVisible();
  expect(screen.getByText('Proposal F1 recorded.')).not.toBeVisible();
  fireEvent.click(screen.getByText('Original LoomAI summary'));
  expect(screen.getByText('Proposal F1 recorded.')).toBeVisible();
});

test('improvements link to the first matching evidence, with uncertain suggestions last', async () => {
  const read = {
    title: 'Repeated reads', path: 'orders.ts', line: 8, reason: 'A read in each loop.',
    impact: 'Slower orders.', recommendation: 'Fetch all rows once.', verify: 'Compare query counts.',
    service: 'Query optimization', confidence: 'high', priority: 'high',
  };
  const wait = { ...read, confidence: 'low', title: 'Possible delay', line: 2,
    recommendation: 'Move the call.', verify: 'Measure wait time.' };
  await openSource({
    reviewAreas: ['REQUEST_LATENCY', 'SQL_QUERIES'], jobState: 'completed',
    sourceUpdates: [
      update('OVERVIEW'),
      { topic: 'REQUEST_LATENCY', focus: [], findings: [wait, read] },
      { topic: 'SQL_QUERIES', focus: [], findings: [read] },
    ],
    timeline: [{ type: 'final', status: 'completed', cursor: '4' }],
  });
  const steps = within(screen.getByRole('region', { name: 'Suggested improvements' })).getAllByRole('listitem');
  expect(screen.getByText(/Repository orientation/)).toBeVisible();
  expect(screen.getAllByText(/1 cited file/)).toHaveLength(2);
  expect(screen.queryByText(/No files cited/)).toBeNull();
  expect(steps).toHaveLength(2);
  expect(steps[0]).toHaveTextContent('Fetch all rows once.');
  expect(steps[1]).toHaveTextContent('Confirm first: Measure wait time.');
  expect(steps[1]).not.toHaveTextContent('Move the call.');
  const link = within(steps[0]!).getByRole('link');
  expect(document.getElementById(link.getAttribute('href')!.slice(1))).toHaveTextContent('Compare query counts.');
  expect(post).not.toHaveBeenCalled();
});

test('mixed reviews use the grant expiry for planning, not the worker deadline', async () => {
  const until = Date.now() + 1_200_000;
  const history = await openSource({
    reviewAreas: ['PERFORMANCE', 'CONTROLS'],
    expiresAt: until,
    deadline: until - 600_000,
    sourceUpdates: [
      update('OVERVIEW'),
      { topic: 'PERFORMANCE', focus: [], findings: [{
        title: 'Slow reports', path: 'report.ts', line: 8, reason: 'Repeated reads',
        impact: 'Delayed reports', recommendation: 'Read once', verify: 'Compare timings',
        service: 'Reports', confidence: 'high', priority: 'high',
      }] },
      update('CONTROLS'),
    ],
  });
  const expected = 'Plan by ' + new Date(until).toLocaleString(undefined, {dateStyle: 'medium', timeStyle: 'long'});
  expect(history).toContain(expected);
  expect(screen.getByText(/Plan by/).textContent).toContain(expected);
  expect(screen.getByText(/before the deadline/)).toBeVisible();
});

test('a mixed archive explains the end of planning without suggesting a new deadline', async () => {
  const history = await openSource({
    archived: true, expiresAt: Date.now() - 1000, reviewAreas: allAreas,
  });
  expect(history).not.toContain('Plan by');
  expect(screen.queryByText(/Plan by/)).toBeNull();
  expect(screen.getByText(/This archived summary cannot be used for new work/)).toBeVisible();
});

test('history and completed reports show the ordered plan, actual method pins and observations', async () => {
  const methods = [
    'performance-review:0.3.0',
    'reliability-review:0.3.0',
    'maintainability-review:0.1.0',
    'devops-review:0.1.0',
    'architecture-review:0.1.0',
    'control-evidence:0.1.0',
  ];
  const controls: SourceUpdate = {
    topic: 'CONTROLS',
    effectiveness: 'unverified',
    focus: [],
    paths: ['README.md', 'orders.ts'],
    findings: [
      {
        title: 'Release log',
        path: 'README.md',
        line: 21,
        evidenceKind: 'DOCUMENTED',
        effectiveness: 'unverified',
        reason: 'The release notes describe build checks.',
        impact: 'Documented claim. Effectiveness unverified.',
      },
      {
        title: 'Order checks',
        path: 'orders.ts',
        line: 5,
        evidenceKind: 'OBSERVED_CHECK',
        effectiveness: 'unverified',
        reason: 'The code checks order totals.',
        impact: 'Check observed in source. Effectiveness unverified.',
      },
    ],
  };
  const history = await openSource({
    reviewAreas: allAreas,
    deliveredMethods: methods.map((method, i) => `${allAreas[i]}:${method}:digest`),
    sourceUpdates: [update('OVERVIEW'), ...allAreas.slice(0, -1).map(update), controls],
  });
  expect(history).toContain(
    'Overview / Performance / Reliability / Code readability / Release readiness / Architecture / Documented safeguards'
  );
  expect(screen.getByText('7 of 7 checks received')).toBeVisible();
  expect(screen.getByText(/Pinned commit/)).toHaveTextContent(repository.revision);
  for (const method of methods) expect(screen.getByText(method.replace(':', '@'))).toBeVisible();
  expect(screen.getByText(/4\. Code readability/)).toBeVisible();
  expect(screen.getByText(/5\. Release readiness/)).toBeVisible();
  expect(screen.getByText(/7\. Documented safeguards/)).toBeVisible();
  expect(screen.getByText('Documented claim')).toBeVisible();
  expect(screen.getByText('Check observed in source')).toBeVisible();
  expect(screen.getByText('The code checks order totals.')).toBeVisible();
  expect(screen.getByText('orders.ts:5')).toBeVisible();
  expect(screen.getByText(/Effectiveness unverified/)).toBeVisible();
  expect(screen.queryByText(/Check the fix|Priority:/)).toBeNull();
  expect(screen.queryByText(/Plan by/)).toBeNull();
  expect(post).not.toHaveBeenCalled();
});

test.each([
  ['CI_DEFINITION', 'Verification step defined'],
  ['CI_ATTESTATION', 'Recorded CI attestation'],
  ['TEST_DEFINITION', 'Test definition'],
  ['TEST_RESULT', 'Recorded software test result'],
] as const)(
  'archive retains the evidence kind %s without treating it as a verified result',
  async (evidenceKind, label) => {
    await openSource({
      archived: true,
      reviewAreas: ['CONTROLS'],
      sourceUpdates: [
        update('OVERVIEW'),
        {
          topic: 'CONTROLS',
          focus: [],
          effectiveness: 'unverified',
          findings: [
            {
              title: 'Build record',
              path: 'build.yml',
              line: 8,
              reason: 'A build step.',
              evidenceKind,
              effectiveness: 'unverified',
              impact: label + '. Effectiveness unverified.',
            },
          ],
        },
      ],
    });
    expect(screen.getByText('2 of 2 inventory steps retained')).toBeVisible();
    expect(screen.getByText('No vulnerability scan')).toBeVisible();
    expect(screen.getByText(label)).toBeVisible();
    expect(screen.getByText(/Effectiveness unverified/)).toBeVisible();
    expect(screen.queryByText(/Check the fix|Priority:|Suggested service/)).toBeNull();
    expect(post).not.toHaveBeenCalled();
  }
);

test('an empty safeguards inventory does not imply that the product passed a security check', async () => {
  await openSource({
    reviewAreas: ['CONTROLS'],
    sourceUpdates: [update('OVERVIEW'), update('CONTROLS')],
    timeline: [{ type: 'final', cursor: '3', status: 'completed', summary: 'Inventory complete' }],
  });
  expect(screen.getByText('Safeguards inventory complete')).toBeVisible();
  expect(screen.getByText('No vulnerability scan')).toBeVisible();
  expect(screen.getByText('2 of 2 inventory steps received')).toBeVisible();
  expect(screen.queryByText(/Code review only|^Review complete$/)).toBeNull();
  expect(screen.getByText('Original LoomAI summary')).toBeVisible();
  expect(screen.getByText('The overview returned no observations.')).toBeVisible();
  expect(screen.getByText('No safeguard evidence was reported for this check.')).toBeVisible();
  expect(screen.queryByText(/No new issue|Check the fix|Priority:/)).toBeNull();
  expect(post).not.toHaveBeenCalled();
});

test('a null historical plan keeps the original pair, even with six available now', async () => {
  const history = await openSource({
    reviewAreas: null,
    sourceUpdates: [update('OVERVIEW'), update('PERFORMANCE'), update('RELIABILITY')],
  });
  expect(history).toContain('Overview / Performance / Reliability');
  expect(history).not.toContain('Architecture');
  expect(screen.getByText('3 of 3 checks received')).toBeVisible();
  expect(screen.queryByText(/Architecture|Review methods used/)).toBeNull();
  expect(post).not.toHaveBeenCalled();
});

test('an archive shows its approved order and only the methods and detail actually retained', async () => {
  const history = await openSource({
    archived: true,
    expiresAt: Date.now() - 1000,
    reviewAreas: ['DEVOPS', 'ARCHITECTURE'],
    deliveredMethods: ['DEVOPS:devops-review:0.1.0:digest'],
  });
  expect(history).toContain('Overview / Release readiness / Architecture');
  expect(
    screen.getByText('Approved checks: Overview / Release readiness / Architecture')
  ).toBeVisible();
  expect(screen.getByText('devops-review@0.1.0')).toBeVisible();
  expect(screen.getByText(/Detailed observations are unavailable/)).toBeVisible();
  expect(
    screen.queryByText(/architecture-review|Not received|checks were missed|incomplete/i)
  ).toBeNull();
  expect(screen.queryByRole('button', { name: /Recover|Cancel|Withdraw/ })).toBeNull();
  expect(post).not.toHaveBeenCalled();
});

test('repeated updates do not count for a missing approved check', async () => {
  await openSource({
    reviewAreas: ['ARCHITECTURE', 'MAINTAINABILITY'],
    sourceUpdates: [update('OVERVIEW'), update('ARCHITECTURE'), update('ARCHITECTURE')],
  });
  expect(screen.getByText('Some checks were missed')).toBeVisible();
  expect(screen.queryByText(/Plan by/)).toBeNull();
  expect(screen.getByText('2 of 3 checks received')).toBeVisible();
  expect(screen.getByText(/Received 2 of 3 planned checks/)).toBeVisible();
  expect(post).not.toHaveBeenCalled();
});

test('the partial assessment message counts all opted-in checks', async () => {
  await openSource({
    outcome: 'partial',
    reviewAreas: allAreas,
    sourceUpdates: [update('OVERVIEW'), ...allAreas.map(update)],
  });
  expect(screen.getByText(/Codex finished all 7 checks/)).toBeVisible();
  expect(post).not.toHaveBeenCalled();
});

test('keeps the three checks visible when LoomAI stops and groups repeat citations', async () => {
  const finding = {
    title: 'Timeout treated as success',
    path: 'billing.py',
    line: 8,
    reason: 'Returns sent.',
    impact: 'Missed invoices',
    recommendation: 'Return the error',
    verify: 'Simulate a timeout',
    service: 'Billing',
    confidence: 'high',
    priority: 'high',
  };
  get
    .mockResolvedValueOnce({ ...options, recent: [{ ref: 'approved', selected: 1, expiresAt }] })
    .mockResolvedValue({
      ...report,
      outcome: 'partial',
      source: {
        repository: 'example/invoices',
        repositoryId: 'id0',
        revision: 'e'.repeat(40),
        files: [],
      },
      sourceUpdates: ['OVERVIEW', 'PERFORMANCE', 'RELIABILITY'].map((topic, i) => ({
        topic,
        focus: [1],
        paths: ['billing.py'],
        reviewedLines: 8,
        eligibleFiles: 3,
        findings: i === 1 ? [{ ...finding, title: 'Excessive retry delay' }] : [finding],
      })),
      timeline: [{ type: 'final', status: 'partial', gaps: ['Review incomplete'] }],
    });
  show();
  fireEvent.click(await screen.findByText(/1 finding/));
  await screen.findByText(/Codex finished all 3 checks/);
  expect(screen.getByText('Excessive retry delay')).toBeVisible();
  expect(screen.getByText('Also reported in check 1: Timeout treated as success')).toBeVisible();
  expect(screen.queryByText('Review complete')).not.toBeInTheDocument();
  expect(screen.queryByText('Not covered: Review incomplete')).not.toBeInTheDocument();
});

test('source review binds approval to selected files and shows each check before completion', async () => {
  const source = {
    repository: 'example/booking',
    revision: 'b'.repeat(40),
    files: [
      { id: 'id0', path: 'src/schedule.ts' },
      { id: 'id1', path: 'src/retry.ts' },
    ],
  };
  const codexSnapshot = 'c'.repeat(64);
  get.mockResolvedValue({ ...options, choices: [], source, sourceScanId: 'scan', codexSnapshot });
  post.mockResolvedValue({
    ...report,
    source,
    codexSnapshot,
    jobState: 'running',
    sourceUpdates: [
      {
        topic: 'OVERVIEW',
        focus: [1],
        findings: [
          {
            path: 'src/schedule.ts',
            line: 12,
            priority: 'high',
            confidence: 'medium',
            title: 'Slow calendar',
            impact: 'Appointments take longer to load.',
            reason: 'Reads every week.',
            recommendation: 'Fetch the visible week.',
            verify: 'Test with 100 weeks.',
            service: 'Performance',
          },
        ],
      },
      { topic: 'RELIABILITY', focus: [1], findings: [] },
    ],
  });
  show();
  const submit = await screen.findByRole('button', { name: 'Review selected code' });
  fireEvent.click(screen.getByText('schedule.ts'));
  const consent = screen.getByRole('checkbox', { name: /I approve/ });
  fireEvent.click(consent);
  fireEvent.click(screen.getByText('retry.ts'));
  expect(submit).toBeDisabled();
  fireEvent.click(screen.getByText('retry.ts'));
  fireEvent.click(consent);
  fireEvent.click(submit);
  await screen.findByText('Reviewing your code');
  expect(post).toHaveBeenCalledWith(
    '/scanner/reviews',
    expect.objectContaining({
      evidenceIds: ['id0'],
      approvedSourceRevision: source.revision,
      approvedCodexSnapshot: codexSnapshot,
    })
  );
  expect(screen.getByText('src/schedule.ts:12')).toBeInTheDocument();
  expect(screen.getByText('Slow calendar')).toBeInTheDocument();
  expect(screen.getByText('No new issue reported for this check.')).toBeInTheDocument();
  expect(screen.queryByText(/Selected findings/)).not.toBeInTheDocument();
});

test('one product offers both reviews but never carries code consent into a findings request', async () => {
  get.mockResolvedValue({
    ...options,
    ownerEvidence: true,
    sourceAvailable: true,
    evidenceAvailable: true,
    source: {
      repository: 'example/booking',
      revision: 'a'.repeat(40),
      files: [{ id: 'file', path: 'app.ts' }],
    },
    sourceScanId: null,
    codexSnapshot: 'b'.repeat(64),
  });
  post.mockResolvedValue(report);
  show();
  fireEvent.click(await screen.findByText('Review code'));
  fireEvent.click(screen.getByText('app.ts'));
  fireEvent.click(screen.getByRole('checkbox', { name: /I approve/ }));
  fireEvent.click(screen.getByText('All reviews'));
  fireEvent.click(screen.getByText('Review saved findings'));
  fireEvent.click(screen.getByText('Bookings'));
  const button = screen.getByRole('button', { name: 'Start AI review' });
  expect(button).toBeDisabled();
  fireEvent.click(screen.getByRole('checkbox', { name: /with OpenAI and LoomAI/ }));
  fireEvent.click(button);
  await waitFor(() => expect(post).toHaveBeenCalledTimes(1));
  expect(post.mock.calls[0][1]).not.toHaveProperty('approvedCodexSnapshot');
  expect(post.mock.calls[0][1]).not.toHaveProperty('approvedSourceRevision');
  expect(post.mock.calls[0][1]).toHaveProperty('approveOwnerEvidence', true);
});

test('owner reviews show priorities linked to real selections without source approval', async () => {
  get.mockResolvedValue({ ...options, ownerEvidence: true });
  post.mockResolvedValue({
    ...report,
    evidenceUpdates: [
      {
        focus: 'a',
        step: 1,
        reason: 'CONFIDENCE',
        check: 'Check the latest booking result.',
      },
    ],
  });
  show();
  fireEvent.click(await screen.findByText('Bookings'));
  expect(screen.queryByText(/synthetic|test data/i)).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('checkbox', { name: /with OpenAI and LoomAI/ }));
  fireEvent.click(screen.getByRole('button', { name: 'Start AI review' }));
  await screen.findByText('What to check first');
  expect(screen.getByText('Check the latest booking result.')).toBeInTheDocument();
  const request = post.mock.calls[0][1];
  expect(request).toEqual(
    expect.objectContaining({ approveOwnerEvidence: true, evidenceIds: ['id0'] })
  );
  expect(request).not.toHaveProperty('approvedCodexSnapshot');
  expect(request).not.toHaveProperty('approveSyntheticReview');
});

test('a security detail shows the conditional fix and verification only for its own evidence', async () => {
  get.mockResolvedValue({ ...options, ownerEvidence: true });
  post.mockResolvedValue({
    ...report,
    evidenceUpdates: [{
      focus: 'a', step: 2, reason: 'LIMITED_CONTEXT', check: 'Check release status.',
      advice: {
        limitation: 'The release version is unknown.',
        fix: 'If affected, upgrade the library.',
        verification: 'Check the installed version.',
      },
    }],
  });
  show();
  fireEvent.click(await screen.findByText('Bookings'));
  expect(screen.getByText(/Codex also uses its category/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole('checkbox', { name: /with OpenAI and LoomAI/ }));
  fireEvent.click(screen.getByRole('button', { name: 'Start AI review' }));
  expect(await screen.findByText('Suggested fix')).toBeInTheDocument();
  expect(post.mock.calls[0][1]).toHaveProperty('approveSecurityGuidance', true);
  expect(screen.getByText('If affected, upgrade the library.')).toBeInTheDocument();
  expect(screen.queryByText(/No suggestions were returned|No suggestions yet/)).not.toBeInTheDocument();
  expect(screen.getByText(/Check the installed version/)).toBeInTheDocument();
  expect(screen.getByText(/release version is unknown/)).toHaveTextContent('No changes were made');
});

test('the synthetic pilot requires explicit consent for the additional provider', async () => {
  get.mockResolvedValue({ ...options, syntheticReview: true });
  post.mockResolvedValue(report);
  show();
  fireEvent.click(await screen.findByText('Bookings'));
  const start = screen.getByRole('button', { name: 'Start AI review' });
  expect(start).toBeDisabled();
  fireEvent.click(screen.getByRole('checkbox', { name: /with OpenAI and LoomAI/ }));
  fireEvent.click(start);
  await waitFor(() =>
    expect(post).toHaveBeenCalledWith(
      '/scanner/reviews',
      expect.objectContaining({
        approveReadOnlyReview: true,
        approveSyntheticReview: true,
        evidenceIds: ['id0'],
      })
    )
  );
});

test('shows an in-call update without inventing a total or completing the review', async () => {
  const progress = { type: 'progress' as const, cursor: 'c1', status: 'dispatching', progress: 1 };
  const running = { ...report, jobState: 'running', timeline: [progress] };
  get
    .mockResolvedValueOnce({ ...options, recent: [{ ref: 'approved', selected: 1, expiresAt }] })
    .mockResolvedValue(running);
  show();
  fireEvent.click(await screen.findByText(/1 finding/));
  await screen.findByText('Contacting the review worker');
  expect(screen.getByRole('progressbar')).not.toHaveAttribute('aria-valuenow');
  const measured = reviewProgress({ ...running, timeline: [{ ...progress, total: 4 }] });
  expect(measured.step.percent).toBe(25);
  expect(measured.title).toBe('Reviewing selected evidence');
  expect(measured.final).toBeUndefined();
});

test('changing the selection clears approval, and a retry reuses the same request', async () => {
  get.mockResolvedValue(options);
  post.mockRejectedValue(new Error('Lost start response'));
  show();
  const start = await screen.findByRole('button', { name: 'Start AI review' });
  const approval = screen.getByRole('checkbox', { name: /I approve/ });
  expect(start).toBeDisabled();
  expect(approval).toBeDisabled();
  fireEvent.click(screen.getByText('Bookings'));
  fireEvent.click(approval);
  expect(start).toBeEnabled();
  fireEvent.click(screen.getByText('Invoices'));
  expect(approval).not.toBeChecked();
  expect(start).toBeDisabled();
  fireEvent.click(approval);
  fireEvent.click(start);
  await screen.findByText(/Start not confirmed/);
  fireEvent.click(start);
  await waitFor(() => expect(post).toHaveBeenCalledTimes(2));
  expect(post.mock.calls[0]).toEqual(post.mock.calls[1]);
  expect(post).toHaveBeenCalledWith('/scanner/reviews', {
    productId: 'product',
    requestId: 'request-key',
    evidenceIds: ['id0', 'id1'],
    scanId: 'scan',
    approveReadOnlyReview: true,
  });
});

test('answers use the current question and revision; cancellation is not a confirmed stop', async () => {
  const question = { ...report, inputRequestId: 'q1', questions: ['Which feature?'] };
  get.mockImplementation(async url => (url.includes('?productId') ? options : question));
  post
    .mockResolvedValueOnce(question)
    .mockResolvedValueOnce({ ...report, revision: 3 })
    .mockResolvedValueOnce({
      ...report,
      revision: 4,
      stopping: true,
      cancelRequested: true,
      stopUnconfirmed: true,
    });
  show();
  fireEvent.click(await screen.findByText('Bookings'));
  fireEvent.click(screen.getByRole('checkbox', { name: /I approve/ }));
  fireEvent.click(screen.getByRole('button', { name: 'Start AI review' }));
  await screen.findByText('Which feature?');
  expect(screen.queryByText('First draft')).not.toBeInTheDocument();
  expect(screen.getByText('Updated advice')).toBeInTheDocument();
  expect(screen.getByText('Evidence: Bookings')).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('Your answer to LoomAI'), {
    target: { value: 'Bookings' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Send answer' }));
  await screen.findByText('Preparing your recommendation');
  expect(screen.queryByRole('button', { name: 'Recover updates' })).not.toBeInTheDocument();
  expect(screen.getByRole('progressbar')).not.toHaveAttribute('aria-valuenow');
  expect(post).toHaveBeenCalledWith('/scanner/reviews/approved/input', {
    expectedRevision: 2,
    inputRequestId: 'q1',
    answer: 'Bookings',
  });
  fireEvent.click(screen.getByRole('button', { name: 'Cancel review' }));
  await screen.findByText('Cancellation requested');
  expect(screen.getByText(/confirmed that the worker has stopped/)).toBeInTheDocument();
  expect(post).toHaveBeenCalledWith('/scanner/reviews/approved/cancel', { expectedRevision: 3 });
  expect(screen.queryByText('Review cancelled')).not.toBeInTheDocument();
});

test('withdraws approval without retrying an uncertain start', async () => {
  get.mockImplementation(async url => {
    if (url === '/scanner/reviews/approved')
      return { ...report, started: false, timeline: [], revision: undefined };
    if (url.includes('/repositories')) return { enabled: false, repositories: [] };
    return {
      ...options,
      recent: [{ ref: 'approved', selected: 1, expiresAt, started: false }],
    };
  });
  show();
  fireEvent.click(await screen.findByText(/1 finding/));
  fireEvent.click(await screen.findByRole('button', { name: 'Withdraw approval' }));
  await screen.findByText('Choose findings');
  expect(deleteJson).toHaveBeenCalledWith('/scanner/review-grants/approved');
  expect(post).not.toHaveBeenCalled();
});

function openSaved(result: Partial<ReviewReport>) {
  get
    .mockResolvedValueOnce({
      ...options,
      ownerEvidence: true,
      recent: [{ ref: 'approved', selected: 2, mode: 'EVIDENCE', expiresAt }],
    })
    .mockResolvedValue({
      ...report,
      evidence: { a: 'id0', b: 'id1' },
      evidenceIds: ['id0', 'id1'],
      ...result,
    });
  show();
  return screen.findByText(/2 findings/).then(button => fireEvent.click(button));
}

const first = { step: 1, focus: 'a', reason: 'SEVERITY', check: 'Check the older booking.' };

test('saved review separates inventory and detail and leads with the latest priority', async () => {
  await openSaved({
    prioritizedCount: 2,
    detailCount: 1,
    outcome: 'completed',
    evidenceUpdates: [
      first,
      { step: 2, focus: 'b', reason: 'LIMITED_CONTEXT', check: 'Confirm invoice timing.' },
    ],
    timeline: [{ type: 'final', cursor: '3', status: 'completed', coverage: ['a', 'b'] }],
  });
  await screen.findByText('Review complete');
  expect(screen.getByText('2 items prioritized, 1 examined in detail')).toBeInTheDocument();
  expect(screen.getByText(/Confirm invoice timing/)).toBeVisible();
  expect(screen.getByText(/More context needed/)).toBeVisible();
  expect(screen.queryByText(/Evidence received for/)).not.toBeInTheDocument();
  expect(screen.getByText(/older booking/)).not.toBeVisible();
  expect(post).not.toHaveBeenCalled();
});

test('preserves priorities when a detailed result is missing, even on an old completed report', async () => {
  await openSaved({
    prioritizedCount: 2,
    detailCount: 0,
    evidenceUpdates: [first],
    outcome: 'completed',
  });
  await screen.findByText('Review incomplete');
  expect(screen.getByText(/detailed check is missing/)).toBeVisible();
  expect(screen.getByText(/older booking/)).toBeVisible();
  expect(screen.queryByText('Review complete')).not.toBeInTheDocument();
});

test('completion in progress needs no owner intervention and delayed state cannot ask for internal status', async () => {
  const pending = { ...report, deadline: Date.now() + 60000, status: 'RUNNING' };
  expect(reviewProgress(pending)).toMatchObject({
    needsOwner: false,
    needsRecovery: false,
    busy: true,
    title: 'Preparing your recommendation',
  });
  await openSaved({
    ...pending,
    status: 'PAUSED',
    inputRequestId: 'q3',
    questions: ['Latest worker status?'],
    delayed: true,
  });
  await screen.findByText('Checking for missing updates');
  expect(screen.queryByText('Latest worker status?')).not.toBeInTheDocument();
  expect(screen.queryByLabelText('Your answer to LoomAI')).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Recover updates' })).toBeEnabled();
  expect(post).not.toHaveBeenCalled();
});

test.each(['completed', 'failed'])('polls through final delivery until the saved result is %s', async outcome => {
  const waiting = {
    ...report,
    status: 'SUCCEEDED',
    awaitingFinal: true,
    delayed: true,
    timeline: [{ type: 'progress' as const, cursor: '1', progress: 3, total: 3 }],
  };
  await openSaved(waiting);
  await screen.findByText('Preparing your recommendation');
  expect(screen.getByRole('progressbar')).not.toHaveAttribute('aria-valuenow');
  expect(screen.queryByText(/Final assessment not received|Recover updates|100%/)).toBeNull();
  get.mockResolvedValue({ ...report, outcome });
  await screen.findByText(outcome === 'completed' ? 'Review complete' : 'Review failed', {}, { timeout: 8000 });
  expect(screen.queryByRole('progressbar')).toBeNull();
  expect(post).not.toHaveBeenCalled();
}, 12000);

test('actual failure, pause, cancellation and timeout take priority over final delivery', () => {
  const waiting = { ...report, awaitingFinal: true };
  expect(reviewProgress({ ...waiting, status: 'FAILED' }).title).toBe('Review failed');
  expect(reviewProgress({ ...waiting, status: 'PAUSED' }).title).toBe('Review paused');
  expect(reviewProgress({ ...waiting, status: 'CANCELLED' }).title).toBe('Review cancelled');
  expect(reviewProgress({ ...waiting, deadline: Date.now() - 1 })).toMatchObject({
    title: 'Time limit reached', needsRecovery: true, busy: false,
  });
});

test('a saved final cannot outlive its approval or imply a confirmed remote stop', async () => {
  get
    .mockResolvedValueOnce({ ...options, recent: [{ ref: 'approved', selected: 1, expiresAt }] })
    .mockImplementation(async () => ({
      ...report,
      expiresAt: Date.now() + 350,
      outcome: 'cancelled',
      stopUnconfirmed: true,
    }));
  show();
  fireEvent.click(await screen.findByText(/1 finding/));
  await screen.findByText('Worker stop not confirmed');
  expect(screen.getByText('Updated advice')).toBeInTheDocument();
  await screen.findByText('This approval has expired.');
  expect(screen.queryByText('Updated advice')).not.toBeInTheDocument();
});

test('archived reports remain readable after expiry without live review actions', async () => {
  const expired = Date.now() - 1000;
  const item = { ref: 'approved', selected: 1, expiresAt: expired, outcome: 'completed' };
  get.mockImplementation(async url => {
    if (url.includes('/repositories')) return { enabled: false, repositories: [] };
    if (url === '/scanner/reviews/approved')
      return { ...report, archived: true, expiresAt: expired, outcome: 'completed' };
    return {
      ...options,
      available: false,
      admissionNote: 'The daily review limit has been reached.',
      recent: [{ ...item, archived: true }, { ...item, ref: 'expired', selected: 2 }],
    };
  });
  show();
  await screen.findByText(/daily review limit/);
  expect(screen.queryByText(/2 findings/)).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: /Archived report/ }));
  await screen.findByText('Updated advice');
  expect(screen.getByText(/Archived report \(read-only\)/)).toBeVisible();
  expect(screen.queryByText(/Available until|approval has expired/)).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /Recover|Cancel|Withdraw/ })).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'All reviews' })).toBeEnabled();
  expect(post).not.toHaveBeenCalled();
});

test('the final archive flag alone prevents stale recovery and cancellation controls', async () => {
  await openSaved({ archived: true, offline: true, expiresAt: Date.now() - 1000 });
  await screen.findByText('Updated advice');
  expect(screen.queryByRole('button', { name: /Recover|Cancel|Withdraw/ })).not.toBeInTheDocument();
  expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
});

test('reopens the review and recovers missing results without a new grant', async () => {
  get
    .mockResolvedValueOnce({
      ...options,
      available: false,
      recent: [{ ref: 'approved', selected: 1, expiresAt }],
    })
    .mockResolvedValue({ ...report, awaitingFinal: true, deadline: Date.now() - 1 });
  post.mockResolvedValueOnce({
    ...report,
    outcome: 'partial',
    timeline: [
      ...report.timeline,
      { type: 'final', gaps: ['Missing context'], summary: 'Limited coverage' },
    ],
  });
  show();
  fireEvent.click(await screen.findByText(/1 finding/));
  fireEvent.click(await screen.findByRole('button', { name: 'Recover updates' }));
  await screen.findByText('Review incomplete');
  expect(screen.getByText(/Missing context/)).toBeInTheDocument();
  expect(post).toHaveBeenCalledTimes(1);
  expect(post).toHaveBeenCalledWith('/scanner/reviews/approved/recover', {});
  expect(reviewProgress(report).title).not.toBe('Review complete');
});
