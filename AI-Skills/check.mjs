// Offline catalogue checks and blind case export. Never load external packages.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';

const root = new URL('./', import.meta.url);
const json = path => JSON.parse(fs.readFileSync(new URL(path, root), 'utf8'));
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const catalog = json('catalog.json');
const cases = json('evaluations/cases.json');
const names = Object.keys(catalog.skills).sort();
const entries = fs.readdirSync(root, { withFileTypes: true });
const folders = entries.filter(e => e.isDirectory() && !['evaluations', 'portable', 'studio'].includes(e.name));

assert.equal(catalog.formatVersion, 1);
assert.equal(catalog.status, 'draft');
assert.deepEqual(folders.map(e => e.name).sort(), names);
assert.deepEqual(Object.keys(cases).sort(), names);
const inputs = [];
for (const name of names) {
  const method = catalog.skills[name];
  assert.match(name, /^[a-z0-9]+(-[a-z0-9]+)*$/);
  assert.equal(method.path, name + '/SKILL.md');
  // Only the manifest is part of each first-edition package.
  const files = fs.readdirSync(new URL(name + '/', root), { withFileTypes: true });
  assert.ok(files.length === 1 && files[0].isFile() && files[0].name === 'SKILL.md', name);
  const bytes = fs.readFileSync(new URL(method.path, root));
  assert.equal(sha256(bytes), method.sha256, name + ': content changed');
  const contents = bytes.toString('utf8');
  assert.ok(bytes.length <= 8192 && !contents.includes('\r') && !contents.includes('\0'));
  const header = contents.split('\n---\n', 1)[0];
  assert.match(method.version, /^\d{1,6}\.\d{1,6}\.\d{1,6}$/);
  assert.ok(header.split('\n').includes('name: ' + name), name + ': metadata name mismatch');
  assert.ok(header.split('\n').includes('  version: "' + method.version + '"'), name + ': metadata version mismatch');
  const ids = new Set();
  for (const sample of cases[name]) {
    assert.ok(sample.case && !ids.has(sample.case), name + ': missing or duplicate case');
    ids.add(sample.case);
    assert.ok(sample.request.trim() && sample.check.length && sample.check.every(c => c.trim()));
    inputs.push({ skill: name, case: sample.case, request: sample.request });
  }
  assert.ok(ids.size, name + ': no evaluation cases');
}
// Catalogue order is for display. Release identities use ASCII phase order and a final LF.
const original = ['PERFORMANCE', 'RELIABILITY'];
const full = [...original, 'MAINTAINABILITY', 'DEVOPS', 'ARCHITECTURE', 'CONTROLS'];
const improvements = [...full, 'SQL_QUERIES', 'REQUEST_LATENCY', 'CODE_SIZE', 'FRONTEND_WEIGHT', 'DELIVERY_PIPELINE'];
const pins = new Map();
for (const [name, { proposedBinding, version, sha256: digest }] of Object.entries(catalog.skills)) {
  const phase = proposedBinding.sourcePhase;
  if (phase === undefined) continue;
  assert.ok(!pins.has(phase), 'Duplicate source phase: ' + phase);
  pins.set(phase, [phase, name, version, digest].join(':'));
}
const product = [...improvements,
  'LIVE_FUNCTIONS', 'FEATURE_GAPS', 'API_CONTRACTS', 'CRITICAL_FLOW', 'DATA_INTEGRITY', 'BUSINESS_RULES', 'TEST_GAPS',
  'AI_CODE_CLEANUP', 'ERROR_RECOVERY', 'OBSERVABILITY', 'ENV_CONFIG', 'INTEGRATIONS', 'AI_QUALITY', 'PAYMENTS', 'RESOURCE_COST'];
assert.deepEqual([...pins.keys()], product);
const canonical = phases => ['produs.skills.v1', ...phases.map(phase => pins.get(phase)).sort(), ''].join('\n');
const historical = canonical(original);
const complete = canonical(full);
assert.equal(sha256(historical), '76a7b5a19e2b88a01f7af07f8bb0940d543fc94bb849fcc09fefbb3629b3deaa',
  'Historical review map changed');
assert.equal(sha256(complete), 'eb305c078bb85363adf23fac868dad8f8e88c7dd18420f77806f3d79cffbb3af',
  'Full review map changed');
const expanded = canonical(improvements);
assert.equal(sha256(expanded), 'fd57851301214f48a7cf0406ddd41a08f292b163152337697924fdb1a19f9833',
  'Improvement review map changed');
const productMap = canonical(product);
assert.equal(sha256(productMap), '80276844fd92b93c77d5183db8b9b5b1755b26bfedd7cf4503490b41e7591b9a',
  'Product review map changed');
// The shared example can pin a complete release, never a selection.
const map = json('../docs/planning/journey-v1.json').workerMap;
assert.ok([historical, complete, expanded, productMap].includes(map.canonical), 'Unknown journey review map');
assert.equal(sha256(map.canonical), map.digest, 'Review map digest mismatch');
for (const [name, ref] of Object.entries(catalog.externalReferences)) {
  assert.ok(!entries.some(e => e.name === name), name + ': must remain external');
  assert.equal(ref.usage, 'reference-only');
  assert.match(ref.commit, /^[a-f0-9]{40}$/);
}
if (process.argv.includes('--inputs')) {
  console.log(JSON.stringify(inputs, null, 2));
} else {
  console.log('Verified ' + names.length + ' local manifests, ' + inputs.length +
    ' case definitions and ' + Object.keys(catalog.externalReferences).length +
    ' external references. No model or network calls.');
}
