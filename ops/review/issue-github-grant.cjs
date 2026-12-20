// Run on the trusted GitHub App issuer, never in Studio or on a worker.
// stdout is a secret: pipe it directly into a private file on the deployment host.
const fs = require('node:fs');
const { createHash, sign } = require('node:crypto');

const [owner, product, repository] = process.argv.slice(2);
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;
const hash = input => createHash('sha256').update(input).digest('hex');
const check = ok => { if (!ok) throw new Error('Invalid grant'); };
const encode = data => Buffer.from(JSON.stringify(data)).toString('base64url');

async function issue() {
  check(uuid.test(owner) && uuid.test(product) && /^[\w-]+\/[\w.-]+$/.test(repository)
    && !repository.includes('..') && !repository.endsWith('.git'));
  const filename = hash(owner + ':' + product + ':' + repository.toLowerCase()) + '.json';
  if (process.argv[5] === '--filename') return console.log(filename);
  check(process.argv.length === 5 && !process.stdout.isTTY && process.stdout.writable);
  const iss = process.env.APP_SCANNER_GITHUB_APP_ID;
  check(/^\d+$/.test(iss));
  const key = fs.readFileSync(process.env.APP_SCANNER_GITHUB_PRIVATE_KEY_PATH);
  const now = Math.floor(Date.now() / 1000);
  const payload = encode({ alg: 'RS256', typ: 'JWT' }) + '.' + encode({ iss, iat: now - 60, exp: now + 300 });
  const assertion = payload + '.' + sign('RSA-SHA256', Buffer.from(payload), key).toString('base64url');
  async function api(path, bearer, body) {
    const response = await fetch('https://api.github.com/' + path, {
      method: body ? 'POST' : 'GET', redirect: 'error', signal: AbortSignal.timeout(10000),
      headers: { Accept: 'application/vnd.github+json', Authorization: 'Bearer ' + bearer,
        'Content-Type': 'application/json' }, body: body && JSON.stringify(body),
    });
    check(response.ok);
    return response.json();
  }
  const [account, name] = repository.split('/');
  const installation = await api('repos/' + repository + '/installation', assertion);
  check(String(installation.app_id) === iss && !installation.suspended_at
    && installation.account.login.toLowerCase() === account.toLowerCase() && Number.isSafeInteger(installation.id));
  const grant = await api('app/installations/' + installation.id + '/access_tokens', assertion,
    { repositories: [name], permissions: { contents: 'read' } });
  check(grant.permissions.contents === 'read' && Object.entries(grant.permissions)
    .every(([k,v]) => ['contents','metadata'].includes(k) && v === 'read'));
  const list = await api('installation/repositories', grant.token);
  check(list.total_count === 1 && list.repositories.length === 1);
  const repo = list.repositories[0];
  check(repo.private === true && repo.visibility === 'private' && repo.full_name.toLowerCase() === repository.toLowerCase()
    && Number.isSafeInteger(repo.id) && /^ghs_[A-Za-z0-9_.-]{16,2044}$/.test(grant.token)
    && Date.parse(grant.expires_at) <= Date.now() + 3660000 && Date.parse(grant.expires_at) > Date.now() + 60000);
  process.stdout.write(JSON.stringify({ owner, product, repository: repo.full_name,
    repositoryId: String(repo.id), expiresAt: grant.expires_at, token: grant.token }));
}

issue().catch(() => {
  console.error('Could not confirm a private, single-repository, read-only GitHub App grant.');
  process.exitCode = 1;
});
