'use strict';

const fs = require('node:fs');
const { isDeepStrictEqual } = require('node:util');

const uuid = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/;
const tasks = new Map([
  ['journey-next', 'Choose the next step'],
  ['journey-experiment', 'Prepare a customer test'],
  ['journey-interpret', 'Interpret this demand test'],
  ['journey-plan', 'Plan work for accepted findings'],
]);

function check(ok) {
  if (!ok) throw new Error('Check failed');
}

function origin(value) {
  const url = new URL(value);
  check(url.origin === value.replace(/\/$/, ''));
  check(
    url.protocol === 'https:' ||
      (url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname))
  );
  return url.origin;
}

function options(args, env) {
  const [mode, confirmation, workspace] = args;
  check(['manual', 'ai', 'off'].includes(mode) && confirmation === '--isolated-owner');
  check(!env.DEBUG && !env.PWDEBUG && !env.NODE_DEBUG);
  if (mode === 'ai') {
    check(workspace === '--confirm-four' && args.length === 3);
    check(uuid.test(env.JOURNEY_PRODUCT_ID) && uuid.test(env.JOURNEY_REVIEW_ID));
    check(env.JOURNEY_FINDING_SUMMARY?.trim() && env.JOURNEY_FINDING_SUMMARY.length <= 500);
  } else {
    check(
      args.length === 2 ||
        (mode === 'manual' && args.length === 3 && workspace === '--confirm-workspace')
    );
  }
  const app = origin(env.JOURNEY_BASE_URL);
  return {
    mode,
    app,
    api: origin(env.JOURNEY_API_ORIGIN || app) + '/api',
    auth: origin(env.JOURNEY_AUTH_ORIGIN || app),
    workspace: workspace === '--confirm-workspace',
    product: mode === 'ai' ? env.JOURNEY_PRODUCT_ID : null,
    review: mode === 'ai' ? env.JOURNEY_REVIEW_ID : null,
    summary: mode === 'ai' ? env.JOURNEY_FINDING_SUMMARY.trim() : null,
  };
}

function credentials(env) {
  let email = env.JOURNEY_OWNER_EMAIL;
  let password = env.JOURNEY_OWNER_PASSWORD;
  const file = env.JOURNEY_OWNER_FILE;
  delete env.JOURNEY_OWNER_EMAIL;
  delete env.JOURNEY_OWNER_PASSWORD;
  delete env.JOURNEY_OWNER_FILE;
  if (file) {
    check(!email && !password);
    const fd = fs.openSync(
      file,
      fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK
    );
    try {
      const stat = fs.fstatSync(fd);
      check(
        stat.isFile() && stat.uid === process.getuid() && !(stat.mode & 0o077) && stat.size <= 8192
      );
      ({ email, password } = JSON.parse(fs.readFileSync(fd, 'utf8')));
    } finally {
      fs.closeSync(fd);
    }
  }
  check(typeof email === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email));
  check(typeof password === 'string' && password.length > 0);
  return { email, password };
}

// Only continue native browser requests. Consume a permit before dispatch, even on
// timeout/401, so neither the app's refresh interceptor nor a double click can replay.
function guard(config) {
  const { app, api, auth, mode, workspace } = config;
  const origins = new Set([app, new URL(api).origin, auth]);
  const seen = new Set();
  const calls = new Set();
  let pending;
  let failed = false;

  function allow(kind, url, validate = () => true) {
    check(!failed && !pending);
    pending = { kind, url, validate };
  }

  function inspect(request) {
    const url = new URL(request.url());
    const method = request.method();
    check(!failed && origins.has(url.origin));
    if (request.isNavigationRequest()) check(url.origin === app && method === 'GET');
    if (['GET', 'HEAD', 'OPTIONS'].includes(method)) return;

    check(method === 'POST' && pending);
    const { kind, url: expected, validate } = pending;
    pending = undefined;
    if (kind === 'login') {
      check(
        url.origin === auth &&
          url.pathname === '/auth/v1/token' &&
          url.searchParams.get('grant_type') === 'password' &&
          !seen.has('login')
      );
      seen.add('login');
      return;
    }
    check(mode !== 'off' && seen.has('login') && url.href === expected);
    const body = request.postDataJSON();
    if (kind === 'workspace') {
      check(workspace && expected === api + '/workspaces' && !seen.has(kind) && validate(body));
      seen.add(kind);
      return;
    }

    check(body.kind === kind);
    if (kind === 'goal') {
      check(expected === api + '/journeys' + (config.product ? '?product=' + config.product : ''));
    } else {
      const journal = url.pathname.split('/')[3];
      check(
        uuid.test(journal) &&
          expected === api + '/journeys/' + journal + (kind === 'assistance' ? '/assist' : '')
      );
    }
    check(uuid.test(body.command) && !seen.has(body.command));
    seen.add(body.command);
    const data = body.data;
    if (kind === 'assistance') {
      check(mode === 'ai' && expected.endsWith('/assist') && data.confirm === true);
      check(tasks.has(data.task) && !calls.has(data.task) && calls.size < tasks.size);
      check(validate(data, body));
      calls.add(data.task);
      return;
    }
    check(!expected.endsWith('/assist'));
    if (kind === 'finding') check(data.review === config.review && data.text === config.summary);
    check(
      ['goal', 'fact', 'guide', 'experiment', 'start', 'result', 'preference'].includes(kind) ||
        (mode === 'ai' && ['finding', 'dismiss'].includes(kind)) ||
        (mode === 'manual' &&
          [
            'product',
            'costs',
            'preview',
            'approve',
            'apply',
            'proof',
            'decision',
            'followup',
          ].includes(kind))
    );
    check(validate(data, body));
  }

  return {
    allow,
    inspect,
    blocked: () => failed,
    count: () => calls.size,
    verify() {
      check(!failed && !pending);
    },
    async route(route, context) {
      try {
        inspect(route.request());
      } catch {
        failed = true;
        await route.abort().catch(() => {});
        await context.close().catch(() => {});
        return;
      }
      await route.continue().catch(() => {
        failed = true;
      });
    },
  };
}

module.exports = { check, credentials, guard, options, tasks, uuid, same: isDeepStrictEqual };
