'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { guard, options, tasks } = require('./journey-live-guard.cjs');

const app = 'https://example.test';
const env = {
  JOURNEY_BASE_URL: app,
  JOURNEY_PRODUCT_ID: randomUUID(),
  JOURNEY_REVIEW_ID: randomUUID(),
  JOURNEY_FINDING_SUMMARY: 'Synthetic file size observation',
};
const manual = ['manual', '--isolated-owner'];
const paid = ['ai', '--isolated-owner', '--confirm-two'];
const assist = app + '/api/journeys/' + randomUUID() + '/assist';
const request = (url, body) => ({
  url: () => url,
  method: () => 'POST',
  isNavigationRequest: () => false,
  postDataJSON: () => body,
});
function signedIn(args) {
  const g = guard(options(args, env));
  g.allow('login');
  g.inspect(request(app + '/auth/v1/token?grant_type=password'));
  g.verify();
  return g;
}
function ask(g, task, confirm = true, command = randomUUID()) {
  g.allow('assistance', assist);
  g.inspect(request(assist, { kind: 'assistance', command, data: { task, confirm } }));
}
test('production calls require explicit isolated-owner confirmation and designated input', () => {
  assert.throws(() => options(paid.slice(0, 2), env));
  assert.throws(() => options(paid, { ...env, JOURNEY_PRODUCT_ID: '' }));
  assert.throws(() => options(paid, { ...env, JOURNEY_REVIEW_ID: '' }));
  assert.throws(() => options(paid, { ...env, JOURNEY_FINDING_SUMMARY: ' ' }));
  assert.throws(() => options(manual, { ...env, JOURNEY_BASE_URL: 'http://example.test' }));
});
test('manual mode and off mode cannot send AI requests', () => {
  for (const args of [manual, ['off', '--isolated-owner']]) {
    const g = signedIn(args);
    assert.throws(() => ask(g, 'journey-next'));
    assert.equal(g.count(), 0);
  }
});
test('each confirmed task is admitted once, even if another request uses a new command', () => {
  const g = signedIn(paid);
  for (const task of tasks.keys()) ask(g, task);
  g.verify();
  assert.equal(g.count(), 2);
  for (const retired of ['journey-experiment', 'journey-interpret'])
    assert.throws(() => ask(signedIn(paid), retired));
  assert.throws(() => ask(g, 'journey-plan'));
  assert.throws(() => ask(signedIn(paid), 'journey-next', false));
  assert.throws(() => ask(signedIn(paid), 'unknown'));
  const h = signedIn(paid);
  const id = randomUUID();
  ask(h, 'journey-next', true, id);
  assert.throws(() => ask(h, 'journey-plan', true, id));
});
test('only the designated review and summary can be accepted', () => {
  const data = { review: env.JOURNEY_REVIEW_ID, text: env.JOURNEY_FINDING_SUMMARY };
  const save = value => {
    const g = signedIn(paid);
    const url = app + '/api/journeys/' + randomUUID();
    g.allow('finding', url);
    g.inspect(request(url, { command: randomUUID(), kind: 'finding', data: value }));
    g.verify();
  };
  save(data);
  assert.throws(() => save({ ...data, review: randomUUID() }));
  assert.throws(() => save({ ...data, text: 'Unapproved' }));
});
test('a network failure consumes the permit and never resubmits', async () => {
  const g = signedIn(paid);
  let sent = 0;
  const req = request(assist, {
    kind: 'assistance',
    command: randomUUID(),
    data: { task: 'journey-next', confirm: true },
  });
  const route = {
    request: () => req,
    continue: async () => {
      sent++;
      throw Error();
    },
    abort: async () => {},
  };
  g.allow('assistance', assist);
  await g.route(route, { close: async () => {} });
  assert.equal(sent, 1);
  assert.throws(() => g.allow('assistance', assist));
  assert.throws(() => g.verify());
});
