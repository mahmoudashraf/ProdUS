import type { Brief, Fields } from '../platform/journey/journey';
import type { PlatformNotification, Team } from '../platform/types';

import type { ConversationThread, TrialCollaboration } from './types';

export const dueDate = (date?: string) =>
  date && Number.isFinite(Date.parse(date))
    ? new Date(date).toLocaleDateString('en-GB', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        timeZone: 'UTC',
      })
    : 'No date';
export const today = () => new Date().toISOString().slice(0, 10);
export const needsReply = (b: Brief) =>
  !['quoted', 'replied', 'cancelled', 'declined', 'reviewed'].includes(b.state) ||
  (b.state === 'quoted' && !!b.quote && (b.quote.valid < today() || b.quote.due < today()));
export const requestTitle = (b: Brief) =>
  b.state === 'quoted'
    ? needsReply(b)
      ? 'Quote expired'
      : 'Awaiting a decision'
    : b.state === 'agreed'
      ? 'Scope agreed'
      : b.state === 'revision-requested'
        ? 'Revision requested'
        : b.state === 'replied'
          ? 'Advice sent'
          : b.brief.offer
            ? 'Quote requested'
            : 'Feedback requested';
export const unread = (t: ConversationThread, id?: string) => {
  const me = t.participants.find(p => p.user?.id === id);
  return (
    !!id &&
    !!me &&
    !me.archived &&
    !!t.lastMessageAt &&
    (!me.lastReadAt || Date.parse(t.lastMessageAt) > Date.parse(me.lastReadAt))
  );
};
export function manages(team: Team | undefined, id?: string, role?: string) {
  return !!team && !!id && (role === 'ADMIN' || team.manager?.id === id);
}
export function ownTrial(t: TrialCollaboration, id?: string, role?: string) {
  return !!id && (t.initiatedBy?.id === id || manages(t.team, id, role));
}
export function source(t: ConversationThread) {
  if (!t.scopeId) return '';
  const id = encodeURIComponent(t.scopeId);
  switch (t.scopeType) {
    case 'EXPERT_PROFILE':
      return '/expert-network/experts/' + id;
    case 'TEAM_PROFILE':
      return '/expert-network/teams/' + id;
    case 'TEAM_OPENING':
      return '/expert-network/teams/' + id;
    case 'FORMATION_POST':
      return '/expert-network/formation?post=' + id;
    case 'TRIAL_COLLABORATION':
      return '/expert-network/trials?trial=' + id;
    case 'WORKSPACE':
      return '/expert-network/work?workspace=' + id;
    case 'TEAM_JOIN_REQUEST':
      return '/expert-network/join-requests?request=' + id;
    default:
      return '';
  }
}
export function notificationLink(n: PlatformNotification) {
  const url = n.actionUrl || '';
  if (!/^\/(?!\/)/.test(url) || url.includes('\\') || /[\u0000-\u001f]/.test(url)) return '';
  const u = new URL(url, 'https://produs.invalid');
  if (u.pathname.startsWith('//')) return '';
  if (n.sourceId) {
    if (n.sourceType === 'TEAM_JOIN_REQUEST') u.searchParams.set('request', n.sourceId);
    if (n.type === 'NETWORK_TRIAL') u.searchParams.set('trial', n.sourceId);
    if (n.sourceType === 'COMMUNITY_POST' || n.type === 'NETWORK_FORMATION_POST')
      u.searchParams.set('post', n.sourceId);
  }
  return u.pathname + u.search;
}

export function suggestedEdits(questions: string[] | undefined, values: Fields) {
  return (questions || []).slice(0, 12).flatMap((_, index) => {
    const text = String(values['replacement' + index] || '').trim();
    return text ? [{ index, text }] : [];
  });
}
