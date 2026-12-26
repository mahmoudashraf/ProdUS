import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const file = path => new URL(path, import.meta.url);
const read = fs.readFileSync;
const json = path => JSON.parse(read(file(path)));
const hash = bytes => createHash('sha256').update(bytes).digest('hex');

test('SOURCE bindings have only their approved phase and retain display order', () => {
  const methods = Object.entries(json('catalog.json').skills)
    .filter(([, entry]) => entry.proposedBinding.sourcePhase)
    .map(([name, entry]) => [name, entry.version, entry.proposedBinding]);
  assert.deepEqual(methods, [
    ['performance-review', '0.3.0', { sourcePhase: 'PERFORMANCE' }],
    ['reliability-review', '0.3.0', { sourcePhase: 'RELIABILITY' }],
    ['maintainability-review', '0.1.0', { sourcePhase: 'MAINTAINABILITY' }],
    ['devops-review', '0.1.0', { sourcePhase: 'DEVOPS' }],
    ['architecture-review', '0.1.0', { sourcePhase: 'ARCHITECTURE' }],
    ['control-evidence', '0.1.0', { sourcePhase: 'CONTROLS' }],
    ['sql-query-review', '0.1.0', { sourcePhase: 'SQL_QUERIES' }],
    ['request-latency-review', '0.1.0', { sourcePhase: 'REQUEST_LATENCY' }],
    ['code-size-review', '0.1.0', { sourcePhase: 'CODE_SIZE' }],
    ['frontend-weight-review', '0.1.0', { sourcePhase: 'FRONTEND_WEIGHT' }],
    ['delivery-pipeline-review', '0.1.0', { sourcePhase: 'DELIVERY_PIPELINE' }],
    ['live-functions-review', '0.1.0', { sourcePhase: 'LIVE_FUNCTIONS' }],
    ['feature-gaps-review', '0.1.0', { sourcePhase: 'FEATURE_GAPS' }],
    ['api-contracts-review', '0.1.0', { sourcePhase: 'API_CONTRACTS' }],
    ['critical-flow-review', '0.1.0', { sourcePhase: 'CRITICAL_FLOW' }],
    ['data-integrity-review', '0.1.0', { sourcePhase: 'DATA_INTEGRITY' }],
    ['business-rules-review', '0.1.0', { sourcePhase: 'BUSINESS_RULES' }],
    ['test-gaps-review', '0.1.0', { sourcePhase: 'TEST_GAPS' }],
    ['ai-code-cleanup-review', '0.1.0', { sourcePhase: 'AI_CODE_CLEANUP' }],
    ['error-recovery-review', '0.1.0', { sourcePhase: 'ERROR_RECOVERY' }],
    ['observability-review', '0.1.0', { sourcePhase: 'OBSERVABILITY' }],
    ['env-config-review', '0.1.0', { sourcePhase: 'ENV_CONFIG' }],
    ['integrations-review', '0.1.0', { sourcePhase: 'INTEGRATIONS' }],
    ['ai-quality-review', '0.1.0', { sourcePhase: 'AI_QUALITY' }],
    ['payments-review', '0.1.0', { sourcePhase: 'PAYMENTS' }],
    ['resource-cost-review', '0.1.0', { sourcePhase: 'RESOURCE_COST' }],
  ]);
});

test('blind export contains every synthetic request once, without scoring criteria or external methods', () => {
  const inputs = JSON.parse(execFileSync(process.execPath, [fileURLToPath(file('check.mjs')), '--inputs']));
  const cases = json('evaluations/cases.json');
  assert.deepEqual(inputs, Object.keys(cases).sort().flatMap(skill =>
    cases[skill].map(sample => ({ skill, case: sample.case, request: sample.request }))));
  assert.ok(!inputs.some(input => input.skill === 'security-risk-review'));
});

test('the security reference remains external and pinned', () => {
  assert.deepEqual(json('catalog.json').externalReferences, {
    'security-risk-review': {
      repository: 'https://github.com/Loom-AI-Labs/Security-Risk-Scanner',
      tag: 'v0.1.0',
      commit: 'bdcbfdfb3a80b733e07b2d6db4b84105ebd5a653',
      path: 'skills/security-risk-review/SKILL.md',
      usage: 'reference-only'
    }
  });
});

// Exercise the real checker with in-memory changes, never rewrite a shared pin or fixture.
function replaceReads(t) {
  const changes = new Map();
  t.mock.method(fs, 'readFileSync', (url, ...args) => changes.get(url.href) ?? read(url, ...args));
  return changes;
}

test('a locally rehashed method still needs a reviewed release identity', async t => {
  const changes = replaceReads(t);
  const catalog = json('catalog.json');
  const entry = catalog.skills['devops-review'];
  const path = file(entry.path);
  const altered = Buffer.concat([read(path), Buffer.from('\n')]);
  changes.set(path.href, altered);
  await assert.rejects(import('./check.mjs?changed-bytes'), /devops-review: content changed/);
  entry.sha256 = hash(altered);
  changes.set(file('catalog.json').href, JSON.stringify(catalog));
  await assert.rejects(import('./check.mjs?changed-pin'), /Full review map changed/);
});

test('two methods cannot claim one phase', async t => {
  const catalog = json('catalog.json');
  catalog.skills['control-evidence'].proposedBinding.sourcePhase = 'ARCHITECTURE';
  replaceReads(t).set(file('catalog.json').href, JSON.stringify(catalog));
  await assert.rejects(import('./check.mjs?duplicate'), /Duplicate source phase/);
});

test('a selected subset is not a worker release even with a matching hash', async t => {
  const { skills } = json('catalog.json');
  const canonical = 'produs.skills.v1\n' + ['architecture-review', 'control-evidence'].map(name => {
    const entry = skills[name];
    return [entry.proposedBinding.sourcePhase, name, entry.version, entry.sha256].join(':');
  }).join('\n') + '\n';
  replaceReads(t).set(file('../docs/planning/journey-v1.json').href,
    JSON.stringify({ workerMap: { canonical, digest: hash(canonical) } }));
  await assert.rejects(import('./check.mjs?selection'), /Unknown journey review map/);
});
