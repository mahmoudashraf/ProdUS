import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';

import { getJson, postJson } from '../../api';
import OwnerEvidenceReview from '../OwnerEvidenceReview';
import {
  productSkillLabels,
  reviewAreaLabels,
  reviewCapacity,
  type ReviewOptions,
  type ReviewRepository,
} from '../reviewModel';
import SourceReviewForm from '../SourceReviewForm';

jest.mock('../../api', () => ({ getJson: jest.fn(), postJson: jest.fn() }));
const get = jest.mocked(getJson);
const post = jest.mocked(postJson);
const path = '/scanner/reviews';
const repositories = path + '/repositories';
const productOptions = path + '?productId=product';
const github: ReviewRepository = {
  id: 'repo-1',
  name: 'example/orders',
  provider: 'GITHUB',
  branch: 'main',
  revision: 'a'.repeat(40),
  updatedAt: Date.now(),
};
const second: ReviewRepository = {
  ...github,
  id: 'repo-2',
  name: 'example/invoices',
  branch: 'release/1',
};
const choice = {
  evidenceId: 'previous',
  scanId: 'old',
  scanDate: '2026-12-19T01:00:00',
  title: 'Earlier finding',
  severity: 'MEDIUM',
  confidence: 'HIGH',
};
const base: ReviewOptions = {
  available: true,
  ownerEvidence: true,
  choices: [choice],
  recent: [],
};
const snapshot = 'b'.repeat(64);
const areas = [
  'PERFORMANCE',
  'RELIABILITY',
  'MAINTAINABILITY',
  'DEVOPS',
  'ARCHITECTURE',
  'CONTROLS',
];
const labels = [
  'Performance',
  'Reliability',
  'Code readability',
  'Release readiness',
  'Architecture',
  'Documented safeguards',
];
const scoped = (repo: ReviewRepository) => productOptions + '&repositoryId=' + repo.id;
const sourceOptions = (repo: ReviewRepository): ReviewOptions => ({
  ...base,
  sourceAvailable: true,
  reservationMicrosPerTurn: 100_000,
  source: {
    repository: repo.name,
    repositoryId: repo.id,
    revision: repo.revision,
    files: [],
  },
  codexSnapshot: snapshot,
});

function show(
  connected: ReviewRepository[],
  options: () => ReviewOptions = () => base,
  selected: (repo: ReviewRepository) => ReviewOptions = sourceOptions,
  privateRepositories: string[] = []
) {
  get.mockImplementation(async url => {
    if (url === repositories + '?productId=product')
      return { enabled: true, repositories: connected, privateRepositories };
    if (url === productOptions) return options();
    const repo = [github, second].find(item => url === scoped(item));
    if (repo) return selected(repo);
    throw new Error('Unexpected request: ' + url);
  });
  render(
    <QueryClientProvider client={new QueryClient()}>
      <OwnerEvidenceReview productId="product" enabled loading={false} />
    </QueryClientProvider>
  );
}

async function select(repo: ReviewRepository) {
  const picker = screen.queryByRole('combobox', { name: /GitHub repository/ });
  if (!picker) {
    fireEvent.click(await screen.findByRole('button', { name: new RegExp(repo.name) }));
    return;
  }
  fireEvent.mouseDown(picker);
  fireEvent.click(await screen.findByRole('option', { name: new RegExp(repo.name) }));
}

const button = (name: string) => screen.getByRole('button', { name });
const skill = (label: string) =>
  screen.getByLabelText(new RegExp('^' + label), { selector: 'input' });
const order = () =>
  within(screen.getByLabelText('Review order'))
    .getAllByRole('listitem')
    .map(item => item.textContent);
const authorize = () =>
  fireEvent.click(screen.getByRole('checkbox', { name: /permission to connect/ }));
const approve = () =>
  fireEvent.click(screen.getByRole('checkbox', { name: /I approve a read-only review/ }));

beforeEach(() => {
  get.mockReset();
  post.mockReset();
  Object.defineProperty(crypto, 'randomUUID', { configurable: true, value: () => 'request' });
});

test('connecting GitHub selects the returned commit but requires separate review approval', async () => {
  post.mockResolvedValueOnce(second).mockRejectedValueOnce(new Error('Unconfirmed'));
  show([]);
  fireEvent.click(await screen.findByRole('button', { name: 'Connect GitHub repository' }));
  const url = 'https://github.com/' + second.name;
  fireEvent.change(screen.getByLabelText(/Public GitHub URL/), { target: { value: url } });
  authorize();
  fireEvent.change(screen.getByLabelText(/Branch/), { target: { value: ' release/1 ' } });
  expect(button('Connect')).toBeDisabled();
  authorize();
  fireEvent.click(button('Connect'));
  const review = await screen.findByRole('button', { name: 'Review repository' });
  expect(post).toHaveBeenCalledTimes(1);
  expect(post).toHaveBeenCalledWith(repositories, {
    productId: 'product',
    url,
    branch: 'release/1',
    authorized: true,
  });
  expect(get).toHaveBeenCalledWith(scoped(second));
  expect(screen.getByText('Read-only AI review')).toBeVisible();
  expect(screen.getByText(/not a security assessment or a live deployment check/)).toBeVisible();
  expect(screen.getByText(/Pinned commit/)).toHaveTextContent(second.revision);
  expect(screen.getByText(/2 of 2 selected/)).toBeVisible();
  expect(screen.queryByText('Code readability')).toBeNull();
  const access = screen.getByText(
    /isolated local checkout of the complete approved repository revision/
  );
  expect(access).toBeVisible();
  expect(access).toHaveTextContent(
    /read and search files throughout the review with its native read-only tools/
  );
  expect(access).toHaveTextContent(/cannot write to the repository/);
  expect(screen.getByText(/LoomAI receives findings and file references/)).toBeVisible();
  expect(screen.getByText(/Allowance: 1 start/)).toHaveTextContent(
    '3 turns (1 overview + 2 selected topics)'
  );
  expect(screen.getByText(/Budget reservation: USD 0.30/)).toBeVisible();
  expect(screen.getByText('Start authorization time limit unavailable.')).toBeVisible();
  const disclosure = screen.getByText(
    /File paths and contents Codex inspects may be sent to OpenAI/
  );
  expect(disclosure).toBeVisible();
  expect(disclosure).toHaveTextContent(/Redaction is not guaranteed/);
  expect(screen.getByText(/Remove sensitive material before approval/)).toBeVisible();
  expect(
    screen.getByRole('checkbox', {
      name: /read-only review of the entire repository at this commit with OpenAI and LoomAI/,
    })
  ).not.toBeChecked();
  expect(review).toBeDisabled();
  approve();
  fireEvent.click(review);
  await screen.findByText(/Start not confirmed/);
  expect(post).toHaveBeenLastCalledWith(path, {
    productId: 'product',
    requestId: 'request',
    evidenceIds: [second.id],
    scanId: null,
    approveReadOnlyReview: true,
    approveNativeCheckout: true,
    approvedReservationMicros: 300_000,
    reviewAreas: ['PERFORMANCE', 'RELIABILITY'],
    approvedSourceRevision: second.revision,
    approvedCodexSnapshot: snapshot,
  });
});

test('connected code and saved findings have separate review paths and neither starts automatically', async () => {
  show([github, second]);
  expect(await screen.findByRole('button', { name: /example\/orders/ })).toBeEnabled();
  expect(screen.getByRole('button', { name: /example\/invoices/ })).toBeEnabled();
  expect(screen.queryByRole('checkbox')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: /Review saved findings/ }));
  expect(await screen.findByText('Earlier finding')).toBeVisible();
  fireEvent.click(button('All reviews'));
  expect(screen.queryByText('Earlier finding')).toBeNull();
  expect(post).not.toHaveBeenCalled();
});

test('only a granted private repository can be connected and approval is separate', async () => {
  show([], () => base, sourceOptions, [github.name]);
  post.mockResolvedValueOnce({ ...github, privateRepositoryId: 321 });
  fireEvent.click(await screen.findByRole('button', { name: 'Connect GitHub repository' }));
  fireEvent.mouseDown(screen.getByRole('combobox', { name: 'Repository access' }));
  fireEvent.click(await screen.findByRole('option', { name: /Private.*example\/orders/ }));
  expect(screen.queryByLabelText(/Public GitHub URL/)).toBeNull();
  authorize();
  fireEvent.click(button('Connect'));
  await screen.findByRole('button', { name: 'Review repository' });
  expect(post).toHaveBeenCalledTimes(1);
  expect(post).toHaveBeenCalledWith(repositories, {
    productId: 'product',
    url: 'https://github.com/' + github.name,
    authorized: true,
    privateAccess: true,
  });
});

test('the review selection binds the order and invalidates approval on changes', async () => {
  show([github]);
  await select(github);
  const review = await screen.findByRole('button', { name: 'Review repository' });
  approve();
  fireEvent.click(button('Move Reliability up'));
  expect(order()).toEqual(['Overview', 'Reliability', 'Performance']);
  expect(review).toBeDisabled();
  approve();
  fireEvent.click(screen.getByRole('checkbox', { name: /Performance/ }));
  expect(order()).toEqual(['Overview', 'Reliability']);
  expect(review).toBeDisabled();
  approve();
  post.mockRejectedValueOnce(new Error('offline'));
  fireEvent.click(review);
  await screen.findByText(/Start not confirmed/);
  expect(post).toHaveBeenCalledWith(
    path,
    expect.objectContaining({ reviewAreas: ['RELIABILITY'] })
  );
});

const improvements = [
  'SQL_QUERIES',
  'REQUEST_LATENCY',
  'CODE_SIZE',
  'FRONTEND_WEIGHT',
  'DELIVERY_PIPELINE',
];

test('a single focused check replaces defaults and resets approval, even when the allowance is full', async () => {
  show(
    [github],
    () => base,
    repo => ({
      ...sourceOptions(repo),
      availableAreas: [...areas, ...improvements],
      maxAreas: 2,
    })
  );
  await select(github);
  const start = await screen.findByRole('button', { name: 'Review repository' });
  approve();
  expect(skill('SQL queries')).toBeDisabled();
  fireEvent.click(button('Select only SQL queries'));
  expect(start).toBeDisabled();
  expect(order()).toEqual(['Overview', 'SQL queries']);
  expect(screen.getByText(/Budget reservation: USD 0.20/)).toBeVisible();
  expect(post).not.toHaveBeenCalled();
  post.mockRejectedValueOnce(new Error('offline'));
  approve();
  fireEvent.click(start);
  await screen.findByText(/Start not confirmed/);
  expect(post).toHaveBeenCalledWith(
    path,
    expect.objectContaining({
      reviewAreas: ['SQL_QUERIES'],
      approvedReservationMicros: 200_000,
    })
  );
});

test('focused and general skills share one ordered approval and cannot exceed six', async () => {
  show(
    [github],
    () => base,
    repo => ({
      ...sourceOptions(repo),
      availableAreas: [...areas, ...improvements],
      maxAreas: 11,
    })
  );
  await select(github);
  const start = await screen.findByRole('button', { name: 'Review repository' });
  fireEvent.click(button('Clear selection'));
  const names = [
    'SQL queries',
    'Request speed',
    'Simpler code',
    'Page download size',
    'Delivery pipeline',
  ];
  for (const name of names) fireEvent.click(skill(name));
  fireEvent.click(screen.getByRole('tab', { name: /General/ }));
  fireEvent.click(skill('Reliability'));
  expect(skill('Performance')).toBeDisabled();
  fireEvent.click(screen.getByRole('tab', { name: /Focused/ }));
  expect(order()).toEqual(['Overview', ...names, 'Reliability']);
  expect(screen.getByText(/Budget reservation: USD 0.70/)).toBeVisible();
  post.mockRejectedValueOnce(new Error('offline'));
  approve();
  fireEvent.click(start);
  await screen.findByText(/Start not confirmed/);
  expect(post).toHaveBeenCalledWith(
    path,
    expect.objectContaining({
      reviewAreas: [...improvements, 'RELIABILITY'],
      approvedReservationMicros: 700_000,
    })
  );
});

const packages: ReviewOptions['reviewPackages'] = [
  {
    id: 'product',
    title: 'Does my product really work?',
    description: 'From screen to saved data.',
    areas: ['LIVE_FUNCTIONS', 'FEATURE_GAPS', 'API_CONTRACTS', 'CRITICAL_FLOW', 'DATA_INTEGRITY'],
  },
  {
    id: 'cost',
    title: 'Reduce running costs',
    description: 'Review repeated work.',
    areas: ['RESOURCE_COST', 'SQL_QUERIES', 'INTEGRATIONS'],
  },
];

function renderPackages(
  maxAreas = 6,
  availableAreas = Object.keys(reviewAreaLabels),
  presets = packages
) {
  const start = jest.fn();
  render(
    <SourceReviewForm
      options={{ ...sourceOptions(github), maxAreas, availableAreas, reviewPackages: presets }}
      starting={false}
      refreshing={false}
      onStart={start}
    />
  );
  return start;
}

test('adaptive review quotes a maximum and a changed profile clears consent', () => {
  const start = jest.fn();
  const form = (pin: string) => <SourceReviewForm
    options={{
      ...sourceOptions(github), maxAreas: 1, availableAreas: ['SK_LIB_PERFORMANCE'],
      reservationMicrosPerTurn: 300000,
      decisionProfile: { pin, profile: { id: pin === 'pin1' ? 'adaptive.v1' : 'adaptive.v2' }, maxSteers: 6,
        maxFollowUps: 1, turnSeconds: 60, deadlineSeconds: 300 },
      skills: [{ area: 'SK_LIB_PERFORMANCE', name: 'Performance', category: 'Performance',
        description: 'Check work.', service: 'Performance', digest: 'b'.repeat(64) }],
    }}
    starting={false} refreshing={false} onStart={start}
  />;
  const { rerender } = render(form('pin1'));
  expect(screen.getByText(/1 optional follow-up/)).toBeVisible();
  expect(screen.getByText('Review runs for up to 5 minutes after it starts.')).toBeVisible();
  expect(screen.getByText(/Budget reservation: USD 0.90/)).toBeVisible();
  approve();
  rerender(form('pin2'));
  expect(screen.getByText(/discover findings in the same topic/)).toBeVisible();
  expect(button('Review repository')).toBeDisabled();
  approve();
  fireEvent.click(button('Review repository'));
  expect(start).toHaveBeenCalledWith(expect.objectContaining({
    approvedDecisionProfile: 'pin2', approvedReservationMicros: 900000, retainFindings: true,
  }));
});

test('an empty Studio catalogue never offers built-in defaults', () => {
  expect(reviewCapacity({ ...sourceOptions(github), skills: [], availableAreas: areas, maxAreas: 6 }))
    .toEqual({ availableAreas: [], maxAreas: 0 });
});

test('a newly published skill can join an existing selection and approval binds its current file', () => {
  const start = jest.fn();
  const form = (digest: string) => <SourceReviewForm
    options={{
      ...sourceOptions(github),
      availableAreas: [...areas, 'SK_LIB_PERFORMANCE', 'SK_LIB_RELIABILITY', 'SK_CACHE_POLICY', 'SK_UNPUBLISHED'],
      maxAreas: 6,
      skills: [
        { area: 'SK_LIB_PERFORMANCE', name: 'Performance', category: 'Performance',
          description: 'Check work.', service: 'Performance', digest: 'b'.repeat(64) },
        { area: 'SK_LIB_RELIABILITY', name: 'Reliability', category: 'Reliability',
          description: 'Check errors.', service: 'Reliability', digest: 'd'.repeat(64) },
        { area: 'SK_CACHE_POLICY', name: 'Cache efficiency', category: 'Performance',
          description: 'Check repeated reads.', service: 'Application performance', digest },
      ],
    }}
    starting={false} refreshing={false} onStart={start}
  />;
  const { rerender } = render(form('a'.repeat(64)));
  expect(screen.queryByText('Unpublished')).not.toBeInTheDocument();
  expect(screen.queryByText('Architecture')).not.toBeInTheDocument();
  fireEvent.click(skill('Cache efficiency'));
  expect(order()).toEqual(['Overview', 'Performance', 'Reliability', 'Cache efficiency']);
  approve();
  rerender(form('c'.repeat(64)));
  expect(button('Review repository')).toBeDisabled();
  fireEvent.click(button('Select only Cache efficiency'));
  expect(order()).toEqual(['Overview','Cache efficiency']);
  approve();
  fireEvent.click(button('Review repository'));
  expect(start).toHaveBeenCalledWith(expect.objectContaining({
    reviewAreas:['SK_CACHE_POLICY'], approvedReservationMicros:200000,
    approvedSkillDigests:{ SK_CACHE_POLICY:'c'.repeat(64) }, retainFindings:true
  }));
});

test('package preview, replacement, reorder and approval send only the exact displayed sequence', () => {
  const start = renderPackages();
  approve();
  fireEvent.click(screen.getByRole('button', { name: /Does my product/ }));
  expect(order()).toEqual(['Overview', 'Performance', 'Reliability']);
  expect(button('Review repository')).toBeDisabled();
  fireEvent.click(button('Replace selection'));
  expect(order()).toEqual([
    'Overview',
    'Simulated success',
    'Feature completeness',
    'Frontend and API',
    'Customer journey',
    'Data integrity',
  ]);
  expect(screen.getByText(/Budget reservation: USD 0.60/)).toBeVisible();
  expect(start).not.toHaveBeenCalled();
  approve();
  fireEvent.click(button('Move Data integrity up'));
  expect(button('Review repository')).toBeDisabled();
  fireEvent.click(button('Remove Simulated success'));
  approve();
  fireEvent.click(button('Review repository'));
  expect(start).toHaveBeenCalledTimes(1);
  expect(start).toHaveBeenCalledWith(
    expect.objectContaining({
      reviewAreas: ['FEATURE_GAPS', 'API_CONTRACTS', 'DATA_INTEGRITY', 'CRITICAL_FLOW'],
      approvedReservationMicros: 500000,
      approvedSourceRevision: github.revision,
    })
  );
  expect(start.mock.calls[0]?.[0]).not.toHaveProperty('reviewPackages');
});

test('previewing a different package clears approval but keeps the request ID for unchanged work', () => {
  const start = renderPackages();
  fireEvent.click(screen.getByRole('button', { name: /Does my product/ }));
  fireEvent.click(button('Replace selection'));
  expect(screen.queryByText(/Preview:/)).toBeNull();
  approve();
  fireEvent.click(button('Review repository'));
  Object.defineProperty(crypto, 'randomUUID', { configurable: true, value: () => 'another' });
  fireEvent.click(screen.getByRole('button', { name: /Reduce running costs/ }));
  expect(button('Review repository')).toBeDisabled();
  approve();
  fireEvent.click(button('Review repository'));
  expect(start).toHaveBeenCalledTimes(2);
  expect(start.mock.calls[1][0]).toEqual(start.mock.calls[0][0]);
});

test('a package cannot silently shrink and search keeps selections outside the filter', () => {
  const start = renderPackages(2);
  fireEvent.click(screen.getByRole('button', { name: /Reduce running costs/ }));
  expect(screen.getByText(/This package needs 3 skills/)).toBeVisible();
  expect(screen.queryByText('Replace selection')).toBeNull();
  fireEvent.click(screen.getByRole('tab', { name: 'Choose skills' }));
  const search = screen.getByRole('searchbox');
  fireEvent.change(search, { target: { value: 'payment' } });
  expect(skill('Payment journey')).toBeDisabled();
  fireEvent.click(button('Select only Payment journey'));
  fireEvent.change(search, { target: { value: 'integrations' } });
  fireEvent.click(skill('External integrations'));
  expect(order()).toEqual(['Overview', 'Payment journey', 'External integrations']);
  approve();
  fireEvent.change(search, { target: { value: 'absent' } });
  expect(screen.getByText('No matching skills.')).toBeVisible();
  expect(fireEvent.keyDown(search, { key: 'Enter' })).toBe(false);
  expect(start).not.toHaveBeenCalled();
});

test('each new skill can run alone, even when no complete package is supported', () => {
  const start = renderPackages(1, Object.keys(productSkillLabels), packages.slice(1));
  expect(screen.queryByText('Review packages')).toBeNull();
  expect(screen.queryByText('SQL queries')).toBeNull();
  for (const [key, label] of Object.entries(productSkillLabels)) {
    fireEvent.click(screen.getByLabelText('Select only ' + label));
    approve();
    fireEvent.click(button('Review repository'));
    expect(start).toHaveBeenLastCalledWith(
      expect.objectContaining({
        reviewAreas: [key],
        approvedReservationMicros: 200000,
      })
    );
  }
});

test('full review is opt-in, ordered by skill, and tied to the pinned approval', async () => {
  show(
    [github],
    () => base,
    repo => ({
      ...sourceOptions(repo),
      availableAreas: [...areas].reverse(),
      maxAreas: 6,
    })
  );
  await select(github);
  const start = await screen.findByRole('button', { name: 'Review repository' });
  expect(order()).toEqual(['Overview', 'Performance', 'Reliability']);
  expect(screen.queryByText(/one hour from approval/)).toBeNull();
  expect(screen.getByText(/2 of 6 selected/)).toHaveTextContent('Owner limit: 6');
  for (const label of labels.slice(2)) expect(skill(label)).not.toBeChecked();
  approve();
  fireEvent.click(button('Select all available'));
  expect(start).toBeDisabled();
  expect(order()).toEqual(['Overview', ...labels]);
  const warning = screen.getByText(/one hour from approval/);
  expect(warning).toHaveTextContent(/review runs within that hour/i);
  expect(
    warning.compareDocumentPosition(screen.getByLabelText(/I approve/)) &
      Node.DOCUMENT_POSITION_FOLLOWING
  ).toBeTruthy();
  expect(screen.getByText('Review order · 7 checks')).toBeVisible();
  expect(screen.getByLabelText('Move Performance up', { selector: 'button' })).toBeDisabled();
  expect(
    screen.getByLabelText('Move Documented safeguards down', { selector: 'button' })
  ).toBeDisabled();
  expect(screen.queryByLabelText(/Move Overview/)).toBeNull();
  expect(post).not.toHaveBeenCalled();
  approve();
  post.mockRejectedValue(new Error('Unconfirmed'));
  fireEvent.click(start);
  await screen.findByText(/Start not confirmed/);
  expect(post).toHaveBeenCalledTimes(1);
  expect(post).toHaveBeenCalledWith(
    path,
    expect.objectContaining({
      approvedSourceRevision: github.revision,
      approveNativeCheckout: true,
      approvedReservationMicros: 700_000,
      reviewAreas: areas,
    })
  );
  const down = screen.getByLabelText('Move Code readability down', { selector: 'button' });
  await waitFor(() => expect(down).toBeEnabled());
  fireEvent.click(down);
  expect(order()).toEqual([
    'Overview',
    'Performance',
    'Reliability',
    'Release readiness',
    'Code readability',
    'Architecture',
    'Documented safeguards',
  ]);
  expect(start).toBeDisabled();
  const consent = screen.getByLabelText(/selected skills in the order shown/);
  expect(consent).not.toBeChecked();
  Object.defineProperty(crypto, 'randomUUID', { configurable: true, value: () => 'reordered' });
  fireEvent.click(consent);
  fireEvent.click(start);
  await waitFor(() => expect(post).toHaveBeenCalledTimes(2));
  expect(post).toHaveBeenLastCalledWith(
    path,
    expect.objectContaining({
      requestId: 'reordered',
      reviewAreas: [
        'PERFORMANCE',
        'RELIABILITY',
        'DEVOPS',
        'MAINTAINABILITY',
        'ARCHITECTURE',
        'CONTROLS',
      ],
    })
  );
}, 12000);

test('the owner sees the selection reservation and start ceiling before consent, never a bill', () => {
  const onStart = jest.fn();
  const form = (reservationMicrosPerTurn: number, timeLimitSeconds = 900) => (
    <SourceReviewForm
      options={{
        ...sourceOptions(github),
        availableAreas: areas,
        maxAreas: 6,
        reservationStarts: 1,
        reservationMicrosPerTurn,
        timeLimitSeconds,
      }}
      starting={false}
      refreshing={false}
      onStart={onStart}
    />
  );
  const { rerender } = render(form(125000));
  const reservation = screen.getByText(/Budget reservation: USD 0.375/);
  expect(reservation).toHaveTextContent('not a bill');
  expect(
    reservation.compareDocumentPosition(screen.getByLabelText(/I approve/)) &
      Node.DOCUMENT_POSITION_FOLLOWING
  ).toBeTruthy();
  expect(screen.getByText(/up to 900 seconds/)).toHaveTextContent('not a review duration estimate');
  fireEvent.click(skill('Reliability'));
  expect(screen.getByText(/Allowance: 1 start/)).toHaveTextContent(
    '2 turns (1 overview + 1 selected topic)'
  );
  expect(reservation).toHaveTextContent('USD 0.25');
  fireEvent.click(button('Select all available'));
  expect(screen.getByText(/Allowance: 1 start/)).toHaveTextContent(
    '7 turns (1 overview + 6 selected topics)'
  );
  expect(reservation).toHaveTextContent('USD 0.875');
  approve();
  rerender(form(1));
  expect(screen.getByText(/Budget reservation: USD 0.000003/)).toBeVisible();
  expect(screen.getByLabelText(/I approve/)).not.toBeChecked();
  approve();
  rerender(form(1, 600));
  expect(screen.getByText(/up to 600 seconds/)).toBeVisible();
  expect(screen.getByLabelText(/I approve/)).not.toBeChecked();
  expect(onStart).not.toHaveBeenCalled();
});

test.each([undefined, null, 0, -1, 0.2, Number.MAX_SAFE_INTEGER])(
  'an unavailable or invalid rate (%s) blocks repository approval',
  rate => {
    const onStart = jest.fn();
    render(
      <SourceReviewForm
        options={{ ...sourceOptions(github), reservationMicrosPerTurn: rate }}
        starting={false}
        refreshing={false}
        onStart={onStart}
      />
    );
    expect(screen.getByText(/Budget reservation unavailable/)).toBeVisible();
    expect(screen.getByLabelText(/I approve/)).toBeDisabled();
    fireEvent.submit(button('Review repository').closest('form')!);
    expect(onStart).not.toHaveBeenCalled();
  }
);

test('a stale reservation refreshes the price and requires a new approval, never auto-retries', async () => {
  let rate = 100_000;
  post
    .mockImplementationOnce(async () => {
      rate = 300_000;
      throw { response: { status: 412 } };
    })
    .mockRejectedValueOnce(new Error('Unconfirmed'));
  show(
    [github],
    () => base,
    repo => ({ ...sourceOptions(repo), reservationMicrosPerTurn: rate })
  );
  await select(github);
  await screen.findByText(/Budget reservation: USD 0.30/);
  approve();
  fireEvent.click(button('Review repository'));
  await screen.findByText(/Check the updated reservation/);
  await screen.findByText(/Budget reservation: USD 0.90/);
  expect(screen.getByLabelText(/I approve/)).not.toBeChecked();
  expect(button('Review repository')).toBeDisabled();
  expect(post).toHaveBeenCalledTimes(1);
  await waitFor(() => expect(screen.getByLabelText(/I approve/)).toBeEnabled());
  Object.defineProperty(crypto, 'randomUUID', { configurable: true, value: () => 'updated' });
  approve();
  fireEvent.click(button('Review repository'));
  await screen.findByText(/Start not confirmed/);
  expect(post).toHaveBeenLastCalledWith(
    path,
    expect.objectContaining({
      requestId: 'updated',
      approvedReservationMicros: 900_000,
    })
  );
});

test('refreshing capacity blocks submission without claiming a start or keeping stale consent', () => {
  const onStart = jest.fn();
  const form = (maxAreas: number, refreshing: boolean) => (
    <SourceReviewForm
      options={{ ...sourceOptions(github), availableAreas: areas, maxAreas }}
      starting={false}
      refreshing={refreshing}
      onStart={onStart}
    />
  );
  const { rerender } = render(form(6, false));
  approve();
  const start = button('Review repository');
  expect(start).toBeEnabled();
  rerender(form(6, true));
  expect(start).toHaveTextContent('Review repository');
  expect(start).toBeDisabled();
  fireEvent.click(start);
  rerender(form(1, false));
  expect(order()).toEqual(['Overview', 'Performance']);
  expect(screen.getByLabelText(/I approve/)).not.toBeChecked();
  expect(button('Review repository')).toBeDisabled();
  expect(onStart).not.toHaveBeenCalled();
});

test('a partial allowance never truncates select-all or allows an extra skill', async () => {
  show(
    [github],
    () => base,
    repo => ({
      ...sourceOptions(repo),
      availableAreas: areas,
      maxReviewAreas: 3,
    })
  );
  await select(github);
  const start = await screen.findByRole('button', { name: 'Review repository' });
  expect(button('Select all available')).toBeDisabled();
  expect(screen.getByText(/Owner limit: 3/)).toBeVisible();
  approve();
  fireEvent.click(skill('Architecture'));
  expect(start).toBeDisabled();
  expect(skill('Code readability')).toBeDisabled();
  fireEvent.click(skill('Reliability'));
  fireEvent.click(skill('Code readability'));
  fireEvent.click(button('Move Code readability up'));
  expect(order()).toEqual(['Overview', 'Performance', 'Code readability', 'Architecture']);
  post.mockRejectedValueOnce(new Error('Unconfirmed'));
  approve();
  fireEvent.click(start);
  await screen.findByText(/Start not confirmed/);
  expect(post).toHaveBeenCalledWith(
    path,
    expect.objectContaining({
      reviewAreas: ['PERFORMANCE', 'MAINTAINABILITY', 'ARCHITECTURE'],
    })
  );
});

test('product-level source respects the owner list, a single slot and a refreshed scope', async () => {
  post.mockRejectedValueOnce(new Error('Unconfirmed'));
  show([], () => ({
    ...sourceOptions(github),
    ownerEvidence: false,
    availableAreas: post.mock.calls.length
      ? ['CONTROLS']
      : ['DEVOPS', 'UNKNOWN', 'RELIABILITY', 'DEVOPS'],
    maxAreas: 1,
  }));
  const start = await screen.findByRole('button', { name: 'Review repository' });
  expect(order()).toEqual(['Overview', 'Reliability']);
  expect(screen.getByText(/1 of 2 selected/)).toHaveTextContent('Owner limit: 1');
  expect(skill('Release readiness')).toBeDisabled();
  fireEvent.click(skill('Reliability'));
  expect(screen.getByRole('checkbox', { name: /I approve/ })).toBeDisabled();
  fireEvent.click(skill('Release readiness'));
  approve();
  fireEvent.click(start);
  await screen.findByText(/Start not confirmed/);
  expect(post).toHaveBeenCalledWith(path, expect.objectContaining({ reviewAreas: ['DEVOPS'] }));
  expect(await screen.findByText('Documented safeguards')).toBeVisible();
  expect(skill('Documented safeguards')).not.toBeChecked();
  expect(button('Review repository')).toBeDisabled();
  fireEvent.click(button('Select all available'));
  expect(order()).toEqual(['Overview', 'Documented safeguards']);
  expect(screen.getByText(/They cannot become tasks/)).toBeVisible();
  expect(screen.queryByText(/one hour from approval/)).toBeNull();
  expect(button('Review repository')).toBeDisabled();
  expect(post).toHaveBeenCalledTimes(1);
});

test.each([
  { availableAreas: areas, maxAreas: 0 },
  { availableAreas: [], maxAreas: 6 },
  { availableAreas: ['UNKNOWN'], maxAreas: 1 },
])('no capacity or no approved skills cannot start a repository review: %j', async capacity => {
  show(
    [github],
    () => base,
    repo => ({ ...sourceOptions(repo), ...capacity })
  );
  await select(github);
  expect(await screen.findByText(/No engineering skills are available/)).toBeVisible();
  expect(button('Select all available')).toBeDisabled();
  expect(button('Review repository')).toBeDisabled();
  expect(screen.getByRole('checkbox', { name: /I approve/ })).toBeDisabled();
  expect(button('Review saved findings')).toBeEnabled();
  expect(post).not.toHaveBeenCalled();
});

test('GitHub default branch is optional and a failed connection can be retried', async () => {
  post.mockRejectedValueOnce(new Error()).mockResolvedValueOnce(github);
  show([]);
  fireEvent.click(await screen.findByRole('button', { name: 'Connect GitHub repository' }));
  const url = 'https://github.com/' + github.name;
  fireEvent.change(screen.getByLabelText(/Public GitHub URL/), { target: { value: url } });
  authorize();
  fireEvent.click(button('Connect'));
  await screen.findByText(/Check that the repository is public/);
  expect(get).not.toHaveBeenCalledWith(scoped(github));
  fireEvent.click(button('Connect'));
  await screen.findByRole('button', { name: 'Review repository' });
  expect(post).toHaveBeenLastCalledWith(repositories, {
    productId: 'product',
    url,
    authorized: true,
  });
});

test('only GitHub can be connected or selected, while legacy GitLab snapshots remain usable', async () => {
  const legacy: ReviewRepository = { ...second, provider: 'GITLAB' };
  show([github, legacy], () => ({
    ...base,
    ownerEvidence: false,
    source: {
      repository: 'gitlab.com/example/legacy',
      revision: legacy.revision,
      files: [{ id: 'file', path: 'legacy.ts' }],
    },
    codexSnapshot: snapshot,
  }));
  expect(await screen.findByText('legacy.ts')).toBeVisible();
  expect(screen.getByText(/Codex sends the selected code to OpenAI/)).toBeVisible();
  expect(
    screen.queryByText(/isolated local checkout|Redaction is not guaranteed/)
  ).not.toBeInTheDocument();
  expect(button('Review selected code')).toBeDisabled();
  expect(screen.queryByRole('button', { name: new RegExp(legacy.name) })).toBeNull();
  await select(github);
  fireEvent.click(await screen.findByRole('button', { name: 'Connect GitHub repository' }));
  fireEvent.change(screen.getByLabelText(/Public GitHub URL/), {
    target: { value: 'https://gitlab.com/example/legacy' },
  });
  authorize();
  expect(button('Connect')).toBeDisabled();
  expect(post).not.toHaveBeenCalled();
});

test('switching repositories and refreshing the same branch both clear commit approval', async () => {
  const refreshed = { ...second, revision: 'c'.repeat(40) };
  post.mockResolvedValueOnce(refreshed);
  show(
    [github, second],
    () => base,
    repo => sourceOptions(post.mock.calls.length ? refreshed : repo)
  );
  await select(github);
  await screen.findByRole('button', { name: 'Review repository' });
  approve();
  expect(button('Review repository')).toBeEnabled();
  await select(second);
  await screen.findByRole('button', { name: 'Review repository' });
  expect(button('Review repository')).toBeDisabled();
  approve();
  fireEvent.click(button('Refresh GitHub commit'));
  expect(button('Refresh')).toBeDisabled();
  authorize();
  fireEvent.click(button('Refresh'));
  await screen.findByText(new RegExp(refreshed.revision));
  expect(post).toHaveBeenCalledWith(repositories, {
    productId: 'product',
    url: 'https://github.com/example/invoices',
    branch: second.branch,
    authorized: true,
  });
  expect(await screen.findByRole('button', { name: 'Review repository' })).toBeDisabled();
});

test('a fresh scan updates both sets of options and opens its own saved findings', async () => {
  const finding = { ...choice, scanId: 'fresh', evidenceId: 'new', title: 'Slow orders' };
  const scanned = () => post.mock.calls.length > 0;
  post
    .mockResolvedValueOnce({ scanId: 'fresh', files: 24, findings: 1 })
    .mockRejectedValueOnce(new Error('Unconfirmed'));
  show(
    [github],
    () => (scanned() ? { ...base, choices: [choice, finding] } : base),
    repo => ({ ...sourceOptions(repo), sourceScanId: scanned() ? 'fresh' : null })
  );
  await select(github);
  await screen.findByRole('button', { name: 'Review repository' });
  approve();
  fireEvent.click(button('Run maintainability scan'));
  await screen.findByText(/24 files checked, 1 finding/);
  expect(post).toHaveBeenCalledWith(repositories + '/repo-1/scan', { productId: 'product' });
  expect(get.mock.calls.filter(([url]) => url === scoped(github))).toHaveLength(2);
  expect(get.mock.calls.filter(([url]) => url === productOptions)).toHaveLength(2);
  expect(button('Review repository')).toBeDisabled();
  fireEvent.click(button('Review saved findings'));
  fireEvent.click(await screen.findByText('Slow orders'));
  expect(
    screen.getByText(/No source code, files or finding descriptions are shared/)
  ).toBeVisible();
  expect(
    screen.queryByText(/isolated local checkout|Redaction is not guaranteed/)
  ).not.toBeInTheDocument();
  expect(screen.queryByText('Earlier finding')).not.toBeInTheDocument();
  expect(button('Start AI review')).toBeDisabled();
  approve();
  fireEvent.click(button('Start AI review'));
  await screen.findByText(/Start not confirmed/);
  expect(post).toHaveBeenCalledTimes(2);
  expect(post).toHaveBeenLastCalledWith(path, {
    productId: 'product',
    requestId: 'request',
    evidenceIds: ['new'],
    scanId: 'fresh',
    approveReadOnlyReview: true,
    approveOwnerEvidence: true,
    approveSecurityGuidance: true,
  });
});

test('scan and saved findings remain available while AI review is unavailable', async () => {
  post
    .mockRejectedValueOnce(new Error())
    .mockResolvedValueOnce({ scanId: 'new', files: 1, findings: 0 });
  show(
    [github],
    () => base,
    () => ({
      ...base,
      sourceAvailable: false,
      admissionNote: 'Please try again tomorrow.',
    })
  );
  await select(github);
  await screen.findByText('Please try again tomorrow.');
  expect(screen.queryByRole('button', { name: 'Review repository' })).not.toBeInTheDocument();
  fireEvent.click(button('Run maintainability scan'));
  await screen.findByText(/Scan not confirmed/);
  fireEvent.click(button('Run maintainability scan'));
  await screen.findByText(/1 file checked, 0 findings/);
  fireEvent.click(button('Review saved findings'));
  expect(await screen.findByText('Earlier finding')).toBeVisible();
  expect(post).toHaveBeenCalledTimes(2);
});
