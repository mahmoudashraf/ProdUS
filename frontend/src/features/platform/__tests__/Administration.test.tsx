import { fireEvent, render, screen } from '@testing-library/react';

import { problems } from '../admin/queue';
import { allowedAction } from '../admin/scanActions';
import { Load } from '../admin/States';
import type {
  AIRecommendation,
  ScanRun,
  ScannerJobHealth,
  ScannerAdminHealth,
  SupportRequest,
} from '../types';

jest.mock('../api', () => ({ getJson: jest.fn() }));
jest.mock('@/hooks/useAuth', () => () => ({ user: { role: 'ADMIN' } }));

const failed = {
  id: 'original',
  triggerType: 'HOSTED_SCAN',
  scanSourceId: 'a',
  depth: 'SAFE_STATIC',
  status: 'FAILED',
} as ScanRun;
const job = (run: ScanRun) =>
  ({ id: run.id, scanRun: run, status: run.status }) as ScannerJobHealth;
const recent = (...runs: ScanRun[]) =>
  ({ recentJobs: runs.map(job), recentImports: [] }) as ScannerAdminHealth;

test('only failed or canceled hosted runs can be retried', () => {
  expect(allowedAction(failed, [])).toEqual('rescan');
  expect(allowedAction({ ...failed, status: 'CANCELED' }, [])).toEqual('rescan');
  expect(allowedAction({ ...failed, status: 'COMPLETED' }, [])).toBeNull();
  expect(allowedAction({ ...failed, triggerType: 'EXTERNAL_IMPORT' }, [])).toBeNull();
  expect(allowedAction(undefined, [])).toBeNull();
});
test('an active comparison prevents duplicate retries but another source does not clear the issue', () => {
  const next: ScanRun = {
    ...failed,
    id: 'next',
    status: 'RUNNING',
    comparisonBaseRunId: failed.id,
  };
  expect(allowedAction(failed, [job(next)])).toBeNull();
  expect(allowedAction(next, [])).toEqual('cancel');
  expect(allowedAction({ ...next, cancelRequested: true }, [])).toBeNull();
  expect(problems(recent(failed, next), [], [], [], [])).toHaveLength(0);
  expect(
    problems(
      recent(failed, { ...next, status: 'COMPLETED', scanSourceId: 'different' }),
      [],
      [],
      [],
      []
    )
  ).toHaveLength(1);
});
test('a resolved urgent request and a superseded fallback do not compete with current issues', () => {
  const resolved = { status: 'RESOLVED', priority: 'URGENT' } as SupportRequest;
  const fallback = {
    id: 'a',
    createdAt: '2026-01-01',
    sourceEntityId: 'p',
    recommendationType: 'MATCH',
    fallback: true,
  } as AIRecommendation;
  const success = { ...fallback, id: 'b', createdAt: '2026-01-02', fallback: false };
  const other = { ...fallback, id: 'c', sourceEntityId: 'other' };
  const issues = problems(undefined, [], [resolved], [], [fallback, success, other]);
  expect(issues.map(i => i.status)).toEqual(['Fallback']);
  expect(issues[0]?.href).toContain('record=c');
});
test('incomplete sources offer retry; permission loss hides cached private data', () => {
  const refetch = jest.fn();
  const view = (status: number) => (
    <Load sources={{ scans: { refetch, isLoading: false, error: { response: { status } } } }}>
      Private records
    </Load>
  );
  const { rerender } = render(view(503));
  expect(screen.getByText(/incomplete/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
  expect(refetch).toHaveBeenCalledTimes(1);
  rerender(view(403));
  expect(screen.getByText('Admin access required')).toBeInTheDocument();
  expect(screen.queryByText('Private records')).toBeNull();
});
