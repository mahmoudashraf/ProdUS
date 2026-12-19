// From a trusted local clone, never a checkout or URL supplied by a review command.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const [out, revision, ...paths] = process.argv.slice(2);
const git = (...args) => execFileSync('git', ['--no-replace-objects', ...args], {
  maxBuffer: 65536, stdio: ['ignore', 'pipe', 'ignore'],
  env: { ...process.env, GIT_NO_LAZY_FETCH: '1', GIT_TERMINAL_PROMPT: '0' },
});
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const check = ok => { if (!ok) throw Error('Invalid source selection or unsupported repository'); };
check(out && /^[a-f0-9]{40}$/.test(revision) && paths.length && paths.length <= 8);
check(git('cat-file', '-t', revision).toString().trim() === 'commit');
const origin = git('config', '--get', 'remote.origin.url').toString().trim();
const remote = /^(?:https:\/\/|git@)(github|gitlab)\.com[/:]([A-Za-z0-9_.-]+(?:\/[A-Za-z0-9_.-]+)+)$/.exec(origin);
check(remote);
const repository = remote[2].replace(/\.git$/, '');
check(new Set(paths).size === paths.length);
let size = 0;
const blobs = new Map();
const files = paths.sort().map(path => {
  check(path.length <= 200 && /^(?:[A-Za-z0-9_@-][A-Za-z0-9_.@-]*\/)*[A-Za-z0-9_@-][A-Za-z0-9_.@-]*\.(?:java|kt|tsx?|jsx?|py|go|rs|cs|rb|php|swift|sql)$/.test(path));
  check(!/(?:^|\/)(?:node_modules|vendor|dist|build|target|generated)\//i.test(path));
  const entry = git('ls-tree', '-z', revision, '--', path).toString();
  const match = /^100(?:644|755) blob ([a-f0-9]{40})\t([^\0]+)\0$/.exec(entry);
  check(match && match[2] === path);
  const body = git('cat-file', 'blob', match[1]);
  size += body.length;
  const text = new TextDecoder('utf-8', {fatal:true, ignoreBOM:true}).decode(body);
  check(size <= 32768 && text.trim() && !/[\x00-\x08\x0b\x0c\x0e-\x1f]|-----BEGIN .*PRIVATE KEY-----|(?:sk-proj-|ghp_|AKIA)[A-Za-z0-9_-]{12,}/.test(text));
  const digest = sha(body);
  blobs.set(digest, body);
  return { path, digest };
});
const manifest = JSON.stringify({provider: remote[1].toUpperCase(), repository, revision, files});
mkdirSync(out, { mode: 0o700 });
for (const [digest, body] of blobs)
  writeFileSync(join(out, digest), body, { flag: 'wx', mode: 0o400 });
writeFileSync(join(out, 'manifest.json'), manifest, { flag: 'wx', mode: 0o400 });
console.log(JSON.stringify({repository, revision, files: files.length, bytes: size, codexSnapshot: sha(manifest)}));
