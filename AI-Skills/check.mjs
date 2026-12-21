// Offline catalogue checks and blind case export. Never load external packages.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';

const root = new URL('./', import.meta.url);
const json = path => JSON.parse(readFileSync(new URL(path, root), 'utf8'));
const catalog = json('catalog.json');
const cases = json('evaluations/cases.json');
const names = Object.keys(catalog.skills).sort();
const entries = readdirSync(root, { withFileTypes: true });
const folders = entries.filter(e => e.isDirectory() && !['evaluations', 'portable'].includes(e.name));

assert.equal(catalog.formatVersion, 1);
assert.equal(catalog.status, 'draft');
assert.deepEqual(folders.map(e => e.name).sort(), names);
assert.deepEqual(Object.keys(cases).sort(), names);
const inputs = [];
const phasePins = [];
for (const name of names) {
  const method = catalog.skills[name];
  assert.match(name, /^[a-z0-9]+(-[a-z0-9]+)*$/);
  assert.equal(method.path, name + '/SKILL.md');
  // Only the manifest is part of each first-edition package.
  const files = readdirSync(new URL(name + '/', root), { withFileTypes: true });
  assert.ok(files.length === 1 && files[0].isFile() && files[0].name === 'SKILL.md', name);
  const bytes = readFileSync(new URL(method.path, root));
  assert.equal(createHash('sha256').update(bytes).digest('hex'), method.sha256, name + ': content changed');
  const contents = bytes.toString('utf8');
  assert.ok(bytes.length <= 8192 && !contents.includes('\r') && !contents.includes('\0'));
  const header = contents.split('\n---\n', 1)[0];
  assert.match(method.version, /^\d{1,6}\.\d{1,6}\.\d{1,6}$/);
  assert.ok(header.split('\n').includes('name: ' + name), name + ': metadata name mismatch');
  assert.ok(header.split('\n').includes('  version: "' + method.version + '"'), name + ': metadata version mismatch');
  const phase = method.proposedBinding.sourcePhase;
  if (phase) phasePins.push([phase, name, method.version, method.sha256].join(':'));
  const ids = new Set();
  for (const sample of cases[name]) {
    assert.ok(sample.case && !ids.has(sample.case), name + ': missing or duplicate case');
    ids.add(sample.case);
    assert.ok(sample.request.trim() && sample.check.length && sample.check.every(c => c.trim()));
    inputs.push({ skill: name, case: sample.case, request: sample.request });
  }
  assert.ok(ids.size, name + ': no evaluation cases');
}
// The receiver and worker agree on the same sorted phase map, including the final LF.
const map = json('../docs/planning/journey-v1.json').workerMap;
const canonical = ['produs.skills.v1', ...phasePins.sort(), ''].join('\n');
assert.deepEqual(phasePins.map(pin => pin.split(':')[0]), ['PERFORMANCE', 'RELIABILITY']);
assert.equal(canonical, map.canonical, 'Review phases differ from the journey contract');
assert.equal(createHash('sha256').update(canonical).digest('hex'), map.digest, 'Review map digest mismatch');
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
