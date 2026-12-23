import {
  suggestedEdits,
  manages,
  needsReply,
  notificationLink,
  ownTrial,
  requestTitle,
  source,
  unread,
} from '../../expert-network/networkModel';
import type { ConversationThread, TrialCollaboration } from '../../expert-network/types';
import type { Brief } from '../journey/journey';
import type { Team, PlatformNotification } from '../types';

const team = { id: 'team', manager: { id: 'lead' } } as Team;
test('acting for a team requires that team, not just a user role', () => {
  expect(manages(team, 'lead', 'SPECIALIST')).toBe(true);
  expect(manages(team, 'member', 'TEAM_MANAGER')).toBe(false);
  expect(manages(undefined, 'member', 'ADMIN')).toBe(false);
  const trial = { team, initiatedBy: { id: 'maker' } } as TrialCollaboration;
  expect(ownTrial(trial, 'member', 'TEAM_MANAGER')).toBe(false);
  expect(ownTrial(trial, 'maker')).toBe(true);
  expect(ownTrial(trial, 'lead')).toBe(true);
});
test('expired quotes move back to action; agreement is advice, not a workspace', () => {
  const brief = { state: 'quoted', quote: { due: '2099-06-01', valid: '2099-05-01' } } as Brief;
  expect(needsReply(brief)).toBe(false);
  const old = { ...brief, quote: { ...brief.quote!, valid: '2001-05-01' } };
  expect(needsReply(old)).toBe(true);
  expect(requestTitle(old)).toBe('Quote expired');
  for (const state of ['agreed', 'revision-requested', 'sent'])
    expect(needsReply({ ...brief, state })).toBe(true);
  for (const state of ['declined', 'cancelled', 'reviewed', 'replied'])
    expect(needsReply({ ...brief, state })).toBe(false);
});
test('unread counts use the signed-in participant, not conversation totals', () => {
  const t = {
    participants: [
      { user: { id: 'lead' }, lastReadAt: '2026-12-22' },
      { user: { id: 'maker' }, lastReadAt: '2026-12-24' },
    ],
    lastMessageAt: '2026-12-23',
  } as ConversationThread;
  expect(unread(t, 'lead')).toBe(true);
  expect(unread(t, 'maker')).toBe(false);
  expect(unread(t, 'unknown')).toBe(false);
});
test('source links stay inside the application and point to the original item', () => {
  const n = {
    sourceType: 'COMMUNITY_POST',
    sourceId: 'post',
    actionUrl: '/expert-network/channels?channel=launch',
  } as PlatformNotification;
  expect(notificationLink(n)).toBe('/expert-network/channels?channel=launch&post=post');
  for (const actionUrl of [
    '/a/..//outside.test',
    'https://outside.test',
    '//outside.test',
    'javascript:alert(1)',
    '/\\outside.test',
  ])
    expect(notificationLink({ ...n, actionUrl })).toBe('');
  expect(source({ scopeType: 'WORKSPACE', scopeId: 'a' } as ConversationThread)).toBe(
    '/expert-network/work?workspace=a'
  );
  expect(source({ scopeType: 'DIRECT' } as ConversationThread)).toBe('');
});

test('an optional replacement uses its original position in the shared brief', () => {
  const input = {
    replacement0: '  ',
    replacement2: ' When do you issue refunds? ',
    replacement3: 'Not shared',
  };
  expect(suggestedEdits(['one', 'two', 'three'], input)).toEqual([
    { index: 2, text: 'When do you issue refunds?' },
  ]);
  expect(suggestedEdits(undefined, input)).toEqual([]);
});
