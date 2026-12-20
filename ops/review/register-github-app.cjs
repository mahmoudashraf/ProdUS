// One-time registration on an operator's machine. No secret passes through the web UI.
const { createServer } = require('node:http');
const { randomBytes } = require('node:crypto');
const { mkdirSync, writeFileSync, existsSync } = require('node:fs');
const { join, isAbsolute } = require('node:path');

const [dir, account] = process.argv.slice(2);
if (!dir || !isAbsolute(dir) || !/^[a-z\d-]{1,39}$/i.test(account)) throw Error('Supply private directory and GitHub owner');
const output = join(dir, 'credentials.json');
mkdirSync(dir, { recursive: true, mode: 0o700 });
if (existsSync(output)) throw Error('Registration already exists');
const local = '127.0.0.1';
const state = randomBytes(32).toString('hex');
const start = '/' + randomBytes(18).toString('hex');
const home = 'https://produs.demos.loomai.pro';
const callback = home + '/github/callback';
let used = false;
const server = createServer(async (req, res) => {
  const host = local + ':' + server.address().port;
  const url = new URL(req.url, 'http://' + host);
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Referrer-Policy','no-referrer');
  res.setHeader('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'; form-action https://github.com");
  res.setHeader('Content-Type','text/html; charset=utf-8');
  if (req.headers.host !== host || req.method !== 'GET' || used) return res.writeHead(400).end();
  if (url.pathname === start) {
    const manifest = {
      name: 'ProdUS Repository Reviews', url: home,
      description: 'Connect selected GitHub repositories to ProdUS for read-only reviews.',
      public: true, hook_attributes: { active: false, url: home + '/github/events' },
      redirect_url: 'http://' + host + '/finish', callback_urls: [callback],
      default_permissions: { contents: 'read' }, default_events: []
    };
    return res.end('<title>Register ProdUS</title><h1>ProdUS Repository Reviews</h1>' +
      '<p>Installable by GitHub users. Read-only contents and metadata. No webhooks.</p>' +
      '<form method="post" action="https://github.com/settings/apps/new?state=' + state + '">' +
      '<input type="hidden" name="manifest" value="' + JSON.stringify(manifest).replaceAll('"','&quot;') +
      '"><button>Continue to GitHub</button></form>');
  }
  const code = url.searchParams.get('code');
  if (url.pathname !== '/finish' || url.searchParams.get('state') !== state || !/^[\w-]{10,200}$/.test(code || ''))
    return res.writeHead(400).end();
  used = true;
  try {
    const r = await fetch('https://api.github.com/app-manifests/' + code + '/conversions',
      { method:'POST', redirect:'error', signal:AbortSignal.timeout(15000), headers:{Accept:'application/vnd.github+json'} });
    if (!r.ok) throw Error();
    const app = await r.json();
    if (app.owner?.login !== account || !app.pem || !app.client_secret || !app.client_id ||
        !app.slug || !app.id || app.permissions.contents !== 'read' ||
        !Object.entries(app.permissions).every(([k,v]) => ['contents','metadata'].includes(k) && v === 'read')) throw Error();
    writeFileSync(output, JSON.stringify({ appId:app.id, clientId:app.client_id, clientSecret:app.client_secret,
      slug:app.slug, privateKey:app.pem, callback, encryptionKey:randomBytes(32).toString('base64') }),
      { mode:0o600, flag:'wx' });
    console.log('Registered:', app.slug);
    res.setHeader('Connection','close');
    res.end('<title>ProdUS registered</title>Registered. Credentials stored privately. You can close this tab.');
  } catch {
    process.exitCode = 1;
    res.writeHead(502).end('Could not verify and save this registration. Check the app settings.');
  } finally {
    server.close();
    server.closeIdleConnections();
  }
});
server.listen(0,local,()=>console.log('Registration page: http://' + local + ':' + server.address().port + start));
setTimeout(()=>server.close(), 1800000).unref();
