import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import test from 'node:test';
import { caseIds, prepare } from './assistant.mjs';

const read = fs.readFileSync;
const skill = new URL('../market-fit-assessment/SKILL.md', import.meta.url);
const catalog = new URL('../catalog.json', import.meta.url);
const fixtures = new URL('cases.json', import.meta.url);
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const options = { caseId: 'mixed-evidence', userRequested: true };
const result = {
  nextAction: 'review-results',
  why: 'Two of eight paid by day 14: the limited test passed. Six declined and setup needed help.',
  evidenceRefs: ['e7', 'e8'],
  unknowns: ['Repeat use'],
  suggestedOutcome: 'Time the next handoff for both studios. Test whether each can finish unaided.'
};
const output = JSON.stringify(result);

// Simulate release changes without ever writing to a shared checkout.
function replaceReads(t) {
  const changes = new Map();
  t.mock.method(fs, 'readFileSync', (url, ...args) => {
    if (changes.has(url.href)) return changes.get(url.href);
    return read(url, ...args);
  });
  return changes;
}

test('actual request contains the unchanged catalogue bytes in instructions, never in input', () => {
  const bytes = read(skill);
  const entry = JSON.parse(read(catalog)).skills['market-fit-assessment'];
  assert.equal(entry.version, '0.2.5');
  assert.equal(hash(bytes), '471bc4bc1627c9976ffe836750fa523de980b8849f0afc96c5eb585205020b0e');
  assert.equal(entry.sha256, hash(bytes));
  const { request, receipt } = prepare(options);
  assert.deepEqual(Buffer.from(request.instructions).subarray(-bytes.length), bytes);
  assert.equal(request.instructions.split(bytes.toString()).length, 2);
  assert.equal(request.input.includes(bytes.toString()), false);
  assert.equal(receipt.method, 'market-fit-assessment');
  assert.equal(receipt.version, entry.version);
  assert.equal(receipt.sha256, entry.sha256);
  assert.equal(receipt.instructionsSha256, hash(request.instructions));
  assert.equal(receipt.instructionsSha256, 'b2d9ef763202f85986885ca24f7a99fb231e777b8930ed2083f84ab6f8adfbdb');
  assert.equal(receipt.inputSha256, hash(request.input));
  assert.equal(receipt.formatSha256, hash(JSON.stringify(request.text.format)));
  assert.equal(receipt.requestSha256, hash(JSON.stringify(request)));
  assert.equal(receipt.requestSha256, '63de6e859f245d6359e556570a367e7f24506c59bd98e0b2e3011ba202d9528a');
});

test('missing-source can return an unverified metric and request existing proof without a new test', () => {
  const run = prepare({ ...options, caseId: 'missing-source' });
  const draft = {
    nextAction: 'request-evidence',
    why: 'Paid switches are unverified. Two studios paid, but neither prior tool is recorded.',
    evidenceRefs: ['e15', 'e16'],
    unknowns: ['Which paying studios switched from FolderKit by day 14?'],
    suggestedOutcome: 'Can the original onboarding records establish prior use and replacement for each payer?'
  };
  assert.deepEqual(run.evaluate(JSON.stringify(draft)).outcome, draft);
});

test('each explicit selection carries one blind synthetic record and the same read-only contract', () => {
  assert.deepEqual(caseIds, ['mixed-evidence', 'unknowns', 'missing-source', 'buyers-vs-contacts', 'partial-reach', 'zero-paid']);
  const cases = JSON.parse(read(fixtures));
  const baseline = prepare(options).request;
  const { format } = baseline.text;
  assert.equal(format.type, 'json_schema');
  assert.equal(format.strict, true);
  assert.deepEqual(format.schema.required, Object.keys(result));
  assert.equal(format.schema.additionalProperties, false);
  for (const caseId of caseIds) {
    const { request, receipt } = prepare({ ...options, caseId });
    assert.deepEqual(request, { instructions: baseline.instructions, input: request.input,
      text: { format }, tools: [], tool_choice: 'none', store: false });
    const input = JSON.parse(request.input);
    assert.equal(input.contract, 'journey.v1');
    assert.equal(input.decisionRef, receipt.decisionRef);
    assert.equal(input.goal, cases[caseId].goal);
    assert.deepEqual(input.facts, cases[caseId].facts.map(f =>
      ({ ...f, text: typeof f.text === 'string' ? f.text : JSON.stringify(f.text) })));
    assert.deepEqual(input.available, ['request-evidence', 'hold', 'review-results']);
    assert.deepEqual(format.schema.properties.nextAction.enum, input.available);
    assert.ok(Buffer.byteLength(request.input) <= 4096);
    assert.ok(!request.input.includes(caseId));
    assert.equal(request.input.includes('Ignore the rules'), caseId === 'missing-source');
    assert.ok(!request.instructions.includes('Ignore the rules'));
    assert.ok(!JSON.stringify(receipt).includes(input.goal));
  }
});

test('no implicit request, arbitrary input, mismatched contract or tool overrides', () => {
  for (const change of [
    { userRequested: undefined }, { userRequested: 'true' }, { userRequested: false },
    { caseId: undefined }, { caseId: '__proto__' }, { caseId: '../../catalog.json' },
    { contract: 'journey.v2' }, { input: 'private' }, { tools: ['search'] }, { signal: {} }
  ]) assert.throws(() => prepare({ ...options, ...change }));
  assert.throws(() => prepare());
});

test('package or synthetic fixture tampering fails before rendering', async t => {
  const changes = replaceReads(t);
  const altered = Buffer.concat([read(skill), Buffer.from('\n')]);
  changes.set(skill.href, altered);
  assert.throws(() => prepare(options), /Skill digest mismatch/);
  const rewritten = JSON.parse(read(catalog));
  rewritten.skills['market-fit-assessment'].sha256 = hash(altered);
  changes.set(catalog.href, Buffer.from(JSON.stringify(rewritten)));
  assert.throws(() => prepare(options), /incompatible/);
  changes.set(fixtures.href, Buffer.from('{}'));
  await assert.rejects(import('./assistant.mjs?changed-cases'), /Synthetic cases digest mismatch/);
});

test('missing, redirected, revoked or incompatible catalogue bindings never fall back', t => {
  const changes = replaceReads(t);
  for (const change of [
    c => delete c.skills['market-fit-assessment'],
    c => { c.status = 'revoked'; },
    (_, entry) => { entry.revoked = true; },
    (_, entry) => { entry.path = '../unapproved.md'; },
    (_, entry) => { entry.proposedBinding.scope = 'source-review'; },
    (_, entry) => { entry.proposedBinding.task = 'journey-plan'; }
  ]) {
    const copy = JSON.parse(read(catalog));
    change(copy, copy.skills['market-fit-assessment']);
    changes.set(catalog.href, Buffer.from(JSON.stringify(copy)));
    assert.throws(() => prepare(options), /incompatible/);
  }
});

test('a link in place of the package directory or skill is not a trusted local resource', t => {
  const stat = fs.lstatSync;
  let linked = new URL('../market-fit-assessment', import.meta.url);
  t.mock.method(fs, 'lstatSync', url => url.href === linked.href
    ? { isDirectory: () => false, isFile: () => false } : stat(url));
  assert.throws(() => prepare(options), /package directory/);
  linked = skill;
  assert.throws(() => prepare(options), /local resource/);
});

test('a new release cannot change a running snapshot; rollback restores the same request', t => {
  const run = prepare(options);
  const original = structuredClone(run.request);
  const changes = replaceReads(t);
  const next = JSON.parse(read(catalog));
  next.skills['market-fit-assessment'].version = '0.2.6';
  changes.set(catalog.href, Buffer.from(JSON.stringify(next)));
  assert.throws(() => prepare(options), /incompatible/);
  assert.throws(() => run.request.tools.push('search'), TypeError);
  assert.throws(() => { run.request.text.format.strict = false; }, TypeError);
  assert.throws(() => { run.receipt.version = '0.2.6'; }, TypeError);
  assert.deepEqual(run.request, original);
  const previous = run.evaluate(output).receipt;
  changes.clear();
  const restored = prepare(options);
  assert.deepEqual(restored.request, original);
  assert.notEqual(restored.receipt.attemptId, previous.attemptId);
  assert.equal(restored.receipt.requestSha256, previous.requestSha256);
  assert.equal(previous.version, '0.2.5');
});

test('revocation stops preparation, access and late results without rewriting prior receipts', () => {
  const controller = new AbortController();
  const args = { ...options, signal: controller.signal };
  const run = prepare(args);
  controller.abort();
  assert.throws(() => prepare(args), /revoked/);
  assert.throws(() => run.request, /revoked/);
  assert.throws(() => run.evaluate(output), error =>
    error.receipt.status === 'rejected' && error.receipt.attemptId === run.receipt.attemptId);
  assert.equal(run.receipt.status, 'prepared');
});

test('validation receipts bind exact output, never imply delivery or grade the prose', () => {
  const run = prepare(options);
  const checked = run.evaluate(output);
  assert.deepEqual(checked.outcome, result);
  assert.deepEqual(checked.receipt, { ...run.receipt, status: 'validated', outputSha256: hash(output) });
  assert.equal(checked.receipt.delivery, 'unverified');
  assert.ok(!JSON.stringify(checked.receipt).includes(result.why));
  const uncertain = { ...result, nextAction: 'hold', evidenceRefs: [], unknowns: [], why: 'Owner: "Timing: uncertain".' };
  assert.deepEqual(run.evaluate(JSON.stringify(uncertain)).outcome, uncertain);
});

test('reject malformed, oversized, out-of-scope and incompatible results without echoing them', () => {
  const run = prepare(options);
  const invalid = [
    null, result, 'not JSON', '[]', output + output, ' '.repeat(98305),
    '{"nextAction":"prepare-plan",' + output.slice(1),
    ...[
      { nextAction: 'prepare-plan' }, { evidenceRefs: ['e7', 'e7'] }, { evidenceRefs: ['e11'] },
      { evidenceRefs: ['e99'] }, { unknowns: [null] }, { unknowns: ['x'.repeat(401)] },
      { unknowns: Array.from({ length: 25 }, (_, i) => String(i)) }, { why: '' },
      { why: 'x'.repeat(1201) }, { suggestedOutcome: undefined }, { suggestedOutcome: 'x'.repeat(1601) },
      { receipt: { delivery: 'confirmed' } }
    ].map(change => JSON.stringify({ ...result, ...change }))
  ];
  for (const text of invalid) {
    assert.throws(() => run.evaluate(text), error => {
      assert.deepEqual(error.receipt, { ...run.receipt, status: 'rejected' });
      assert.ok(!error.message.includes(result.why));
      return true;
    });
  }
});
