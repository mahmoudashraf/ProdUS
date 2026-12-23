export type Tone = 'error' | 'warning' | 'success' | 'info' | 'neutral';
export function toneFor(status?: string): Tone {
  if (
    [
      'FAILED',
      'FAIL',
      'OVERDUE',
      'BLOCKED',
      'BLOCKER',
      'SUSPENDED',
      'URGENT',
      'CRITICAL',
      'Missing',
    ].includes(status || '')
  )
    return 'error';
  if (
    [
      'WARNING',
      'WARN',
      'DUE_SOON',
      'ESCALATED',
      'Fallback',
      'HIGH',
      'PENDING',
      'CANCELED',
    ].includes(status || '')
  )
    return 'warning';
  if (
    ['COMPLETED', 'SENT', 'PASS', 'ACTIVE', 'RESOLVED', 'VERIFIED', 'Ready', 'SYNCED'].includes(
      status || ''
    )
  )
    return 'success';
  return ['QUEUED', 'RUNNING', 'IN_PROGRESS'].includes(status || '') ? 'info' : 'neutral';
}
export const date = (value?: string) =>
  value && Number.isFinite(Date.parse(value))
    ? new Date(value).toLocaleString(undefined, {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
      })
    : value;
export const human = (value?: string) =>
  value
    ?.toLowerCase()
    .replaceAll('_', ' ')
    .replace(/^./, v => v.toUpperCase()) || 'Not recorded';
