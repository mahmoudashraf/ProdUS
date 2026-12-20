'use strict';

// Standalone operator check. No server setup, API driver, storage injection or cleanup.
const { randomUUID } = require('node:crypto');
const {
  check,
  credentials,
  guard,
  options,
  tasks,
  uuid,
  same,
} = require('./journey-live-guard.cjs');

const usage = `From frontend, with an approved, disposable PRODUCT_OWNER only:
  node scripts/journey-live.cjs off --isolated-owner
  node scripts/journey-live.cjs manual --isolated-owner [--confirm-workspace]
  node scripts/journey-live.cjs ai --isolated-owner --confirm-four

JOURNEY_BASE_URL: trusted app origin, HTTPS or loopback. Set JOURNEY_AUTH_ORIGIN
(Supabase) and JOURNEY_API_ORIGIN (without /api) if different from the app.
JOURNEY_OWNER_EMAIL + JOURNEY_OWNER_PASSWORD, or JOURNEY_OWNER_FILE pointing to
an operator-owned private JSON file (0600) with email and password. No .env load.
Optional JOURNEY_CHROMIUM: trusted local Chromium executable.

off checks a disabled journey without changing switches. manual starts with an
empty private idea, saves synthetic records and attaches a new product. The
workspace option approves a new empty workspace plus one visible service and
milestone if available. No hiring, payments, messages or invitations.
ai requires separate approval for up to four real calls and JOURNEY_PRODUCT_ID
and JOURNEY_REVIEW_ID (UUIDs): a designated synthetic product with no journey,
and a completed, eligible synthetic review. Set JOURNEY_FINDING_SUMMARY to
your approved synthetic summary of its FIRST observation (1-500 characters).
Only that summary is saved for planning. No review is started.
Runs leave saved records. Never rerun a failed submission to resolve uncertainty.`;

const desktop = { width: 1366, height: 900 };
const phone = { width: 390, height: 844 };
const send = 'Send selected context to LoomAI';
const tag = randomUUID().slice(0, 8);
const goal = 'Would small studios try a shared file checklist? Synthetic test ' + tag;
let stage = 'configuration (see --help)';
let gate;

async function journey(p, config, owner) {
  const { app, api, mode } = config;
  const main = p.locator('main');
  const button = name => main.getByRole('button', { name, exact: typeof name === 'string' });
  const click = name => button(name).click();
  const link = name => main.getByRole('link', { name, exact: true });
  const visible = text =>
    main
      .getByText(text, { exact: typeof text === 'string' })
      .filter({ visible: true })
      .first()
      .waitFor();
  const field = name => main.locator('[name="' + name + '"]:visible');
  const fill = async values => {
    for (const [name, value] of Object.entries(values)) await field(name).fill(String(value));
  };
  const select = async (label, value) => {
    await main.getByRole('combobox', { name: label }).click();
    await p.getByRole('option', { name: value, exact: true }).click();
  };
  const back = () => link('Back to decision').click();
  const step = async name => {
    stage = name;
    await click('Choose another step');
    await click(name);
  };
  const layout = async size => {
    await p.setViewportSize(size);
    await main.locator('h1').first().waitFor();
    await p.waitForFunction(width => {
      const m = document.querySelector('main');
      return (
        innerWidth === width &&
        document.documentElement.scrollWidth <= width + 1 &&
        m &&
        m.scrollWidth <= m.clientWidth + 1
      );
    }, size.width);
  };
  const goto = path => p.goto(app + path, { waitUntil: 'domcontentloaded' });
  const response = (path, method = 'GET', timeout = 30000) =>
    p.waitForResponse(
      r =>
        r.request().method() === method &&
        (typeof path === 'function' ? path(r.url()) : r.url() === api + path),
      { timeout }
    );
  const json = async r => {
    check(r.ok());
    return r.json();
  };

  stage = 'real sign-in and owner dashboard';
  await goto('/login');
  await p.getByText('Or continue with', { exact: true }).waitFor();
  check(
    new URL(p.url()).origin === app &&
      !(await p.getByText('Test accounts', { exact: true }).count())
  );
  await p.locator('#email-login').fill(owner.email);
  await p.locator('#password-login').fill(owner.password);
  await p.getByRole('checkbox', { name: 'Remember me' }).uncheck();
  gate.allow('login');
  const [profile, capabilities] = await Promise.all([
    response('/users/me'),
    response('/journeys/capabilities'),
    p.getByRole('button', { name: 'Sign In', exact: true }).click(),
  ]);
  gate.verify();
  const user = await json(profile);
  check(user.role === 'PRODUCT_OWNER' && user.email.toLowerCase() === owner.email.toLowerCase());
  await p.waitForURL(app + '/dashboard');
  await visible(/Your owner Home/);
  const flags = await json(capabilities);
  const explore = link('Explore an idea');
  const inbox = link('Review requests');
  if (mode === 'off') {
    stage = 'disabled entry and direct link';
    check(flags.enabled === false && !(await explore.count()) && !(await inbox.count()));
    await goto('/journey');
    await visible(/This decision is unavailable/);
    check(!(await button('Save my decision').count()));
    await link('Home').click();
    await p.waitForURL(app + '/dashboard');
    return;
  }
  check(flags.enabled && flags.drafts);
  if (mode === 'ai') check(flags.assistance && flags.reassessment);
  await explore.waitFor();
  if (flags.help) {
    stage = 'empty founder inbox';
    await inbox.click();
    await visible('No requests waiting.');
    check(!(await button('Manage my offer').count()));
    await link('Back to Home').click();
  } else {
    check(!(await inbox.count()));
    console.log('SKIP inbox and offers: help disabled');
  }

  let product = config.product;
  let j;
  const path = () => (product ? '/products/' + product + '/journey' : '/journey');
  const home = () => '/journeys' + (product ? '?product=' + product : '');
  const read = async action => {
    const [r] = await Promise.all([response(home()), action()]);
    const data = await json(r);
    check(data.product === product && data.flags.enabled && data.flags.drafts);
    if (j) check(data.id === j.id && data.version === j.version);
    j = data;
    gate.verify();
  };
  const reload = () => read(() => p.reload({ waitUntil: 'domcontentloaded' }));
  const latest = kind => j.entries.findLast(e => e.kind === kind);
  async function save(label, kind, validate = () => true) {
    if (kind !== 'assistance') stage = label;
    const url =
      api + (j.id ? '/journeys/' + j.id : home()) + (kind === 'assistance' ? '/assist' : '');
    const timeout = kind === 'assistance' ? 151000 : 30000;
    const target = kind === 'product' ? u => u.startsWith(api + '/journeys?product=') : home();
    gate.allow(kind, url, (d, body) => body.version === j.version && validate(d));
    const [post, refreshed] = await Promise.all([
      response(u => u === url, 'POST', timeout).then(async r => {
        check(r.ok());
        return r.request().postDataJSON();
      }),
      response(target, 'GET', timeout),
      click(label),
    ]);
    gate.verify();
    const saved = await json(refreshed);
    const entry = saved.entries.at(-1);
    check(uuid.test(saved.id) && (!j.id || j.id === saved.id) && saved.version === j.version + 1);
    check(entry.kind === kind && entry.command === post.command && entry.version === saved.version);
    if (kind === 'product') {
      product = entry.data.product;
      check(uuid.test(product) && saved.name === post.data.name);
    }
    check(saved.product === product && saved.briefs.length === 0);
    j = saved;
    return entry.data;
  }

  stage = 'unused synthetic journey';
  let finding;
  if (mode === 'ai') {
    stage = 'unused product and eligible synthetic review';
    const reviewPath = '/scanner/reviews/' + config.review;
    const [report] = await Promise.all([
      response(reviewPath),
      read(() => goto(path() + '?step=plan&review=' + config.review)),
    ]);
    const review = await json(report);
    check(
      review.productId === product &&
        review.ref === config.review &&
        review.outcome === 'completed' &&
        !review.archived &&
        !review.awaitingFinal &&
        review.expiresAt > Date.now()
    );
    finding =
      review.sourceUpdates?.flatMap(u => u.findings.map(f => f.title))[0] ??
      (review.evidenceUpdates?.[0]?.check || review.evidenceUpdates?.[0]?.reason);
    check(typeof finding === 'string' && finding.trim());
  } else {
    await read(() => explore.click());
  }
  check(j.id === null && j.version === 0 && j.entries.length === 0);
  check(j.flags.help === flags.help && j.flags.assistance === flags.assistance);
  if (product) check(j.flags.reassessment);
  await visible(product ? 'Your next decision' : 'Start with a question');
  await layout(desktop);
  await layout(phone);
  await fill({ goal });
  if (product) {
    await fill({
      audience: 'Small studios',
      milestone: 'Synthetic trial',
      constraints: 'Two hours',
      geography: 'Synthetic market',
      revision: 'Synthetic v1',
    });
  } else if (flags.help) {
    stage = 'help, no contact and preserved draft';
    await visible('Who can help?');
    const empty = !j.offers.some(
      o => o.role === 'Business analyst' && o.valid >= new Date().toISOString().slice(0, 10)
    );
    if (empty) await visible('No current offer. Quote needed.');
    await click('See help options');
    if (empty) await visible(/No matching offer yet/);
    else console.log('SKIP no-match copy: current offer exists');
    await visible(/Save a private question before contacting anyone/);
    await click('Continue independently');
    check((await field('goal').inputValue()) === goal);
  }
  await save('Save my decision', 'goal', d => d.goal === goal);
  if (product) {
    stage = 'accept designated synthetic observation';
    await main.getByRole('combobox', { name: /Saved observation/ }).click();
    const first = p.getByRole('option').nth(1);
    await first.click();
    check((await field('text').inputValue()) === finding);
    await fill({ text: config.summary });
    const accepted = await save('Accept this finding for planning', 'finding');
    check(accepted.review === config.review && accepted.text === config.summary);
  }
  await visible(goal);

  async function offSwitch() {
    const interactive = j.flags.assistance;
    if (interactive) {
      await button('Ask LoomAI').waitFor();
      await save('Continue without AI', 'preference', d => d.optedOut === true);
      await button('Allow AI help').waitFor();
    } else {
      console.log('SKIP interactive opt-out: assistance disabled; checking manual fallback');
    }
    stage = 'AI off across reload and direct link';
    await reload();
    await visible(goal);
    check(j.flags.assistance === interactive);
    if (interactive) {
      check(j.optedOut);
      await button('Allow AI help').waitFor();
    }
    check(!(await button('Ask LoomAI').count()));
    await read(() => goto(path() + '?step=assist'));
    await visible('AI is off. Manual work is still available.');
    check(!(await button(send).count()));
    await back();
    await visible(goal);
    console.log(
      interactive ? 'PASS interactive opt-out and reload' : 'PASS disabled assistance fallback'
    );
  }
  if (mode === 'manual') await offSwitch();

  await step('Add evidence');
  await fill({
    text: 'Synthetic studios track missing files in spreadsheets',
    source: 'Synthetic interview',
    limits: 'No purchase data',
  });
  await save('Save evidence', 'fact');
  await step('Interview questions');
  const question = 'How did you track the last missing file?';
  await fill({ guide: question });
  await save('Save questions', 'guide');
  await layout(desktop);

  await step('Design a test');
  check((await field('guide').inputValue()) === question);
  await fill({
    buyer: 'Studio owner',
    offer: 'File checklist',
    channel: 'Synthetic simulation',
    metric: 'Trial requested',
    denominator: 8,
    threshold: 2,
    days: 14,
    effort: 'Two hours',
    fallback: 'Revise offer',
  });
  await save('Review test', 'experiment');
  await visible('File checklist');
  await save('Start today with these criteria', 'start');
  await click('Record results');
  await visible(/Target: 2 of 8/);
  await fill({ reached: 8, converted: 2, notes: 'Two simulated trial requests' });
  await save('Compare results', 'result');
  await visible(/Try a small pilot/);
  await reload();
  await visible(/Try a small pilot/);
  check(latest('result').data.status === 'limited-trial');
  console.log('PASS founder entry, evidence, interview, test and persisted result');

  if (mode === 'ai') {
    await layout(phone);
    for (const [task, label] of tasks) {
      stage = label;
      await click('Ask LoomAI');
      await select(/What would help/, label);
      const kind =
        task === 'journey-plan' ? 'finding' : task === 'journey-interpret' ? 'result' : 'fact';
      const refs = ['e' + latest(kind).version];
      if (kind !== 'fact') check(await button(send).isDisabled());
      await main.getByRole('checkbox', { name: new RegExp('^' + kind + ' ') }).check();
      await visible(/Uses one AI request/);
      const draft = await save(send, 'assistance', d => d.task === task && same(d.refs, refs));
      stage = label + (draft.status === 'input-required' ? ' (input required)' : ' (check draft)');
      check(draft.run && draft.status === 'draft' && draft.task === task && same(draft.refs, refs));
      check(draft.output?.suggestedOutcome && draft.output.why);
      await visible(draft.output.suggestedOutcome);
      await visible(draft.output.why);
      if (task === 'journey-experiment' || task === 'journey-plan') {
        check(
          task === 'journey-plan' ? Array.isArray(draft.output.steps) : draft.output.experiment
        );
        stage = label + ' (editable suggestion)';
        const plan = task === 'journey-plan';
        if (plan && !draft.output.steps.length) {
          check(!(await button('Review and edit').count()));
          if (draft.output.nextAction === 'request-evidence')
            await button(/Add evidence|Review another finding/).waitFor();
          console.log('No supported work proposed; no empty editor');
        } else {
          const expected = plan ? draft.output.steps[0]?.title : draft.output.experiment.offer;
          check(typeof expected === 'string' && expected.trim());
          await click('Review and edit');
          const editor = field(plan ? 'title0' : 'offer');
          check((await editor.inputValue()) === expected && (await editor.isEditable()));
          // No preview, acceptance, assignment or execution is authorised in AI mode.
          await p.goBack({ waitUntil: 'domcontentloaded' });
          await visible(draft.output.suggestedOutcome);
        }
      }
      await save('Dismiss suggestion', 'dismiss', d => d.version === j.version);
      console.log('PASS', task);
    }
    check(gate.count() === 4);
    await offSwitch();
    check(j.entries.filter(e => e.kind === 'assistance').every(e => !e.data.output));
    return;
  }

  await step('Time and cost');
  await fill({
    period: 'Synthetic month',
    customers: 20,
    price: 49,
    fixed: 100,
    variable: 8,
    shared: 240,
    minutes: 45,
    capacity: 720,
    hourly: 30,
    stressVariable: 14,
    stressMinutes: 90,
    sources: 'Synthetic forecast',
    exclusions: 'Tax',
  });
  await save('Calculate and save', 'costs');
  await visible(/\$150\.00 after unpaid time/);
  await visible(/Busy month/);
  await visible(/-\$420\.00 after unpaid time.*22 hours over capacity/);
  await back();

  await step('Create product');
  const name = 'Synthetic studio ' + tag;
  await fill({ name });
  await save('Create product', 'product', d => d.name === name);
  stage = 'product navigation';
  await p.waitForURL(app + path());
  stage = 'product goal and name';
  await visible(goal);
  await visible('Synthetic studio ' + tag);
  check(!j.choices.workspaces.length && !j.choices.risks.length);
  await reload();
  await visible(goal);

  async function work(workspace, service) {
    const title = workspace ? 'Check synthetic recovery' : 'Test the checklist';
    const proof = workspace ? 'Restore a sample list' : 'Verify repeat use';
    await step('Plan the work');
    if (workspace) {
      await select(/Workspace \(none for DIY\)/, workspace.name);
      await select(/^Service/, service.name);
    }
    await fill({ title, proof });
    const preview = await save('Preview changes', 'preview', d => {
      const s = d.steps[0];
      return (
        d.steps.length === 1 &&
        s.ref === 's1' &&
        s.title === title &&
        s.assignee === 'Me' &&
        s.risks.length === 0 &&
        s.evidenceRefs.length === 0 &&
        (workspace
          ? config.workspace &&
            s.route === 'workspace' &&
            s.workspace === workspace.id &&
            s.service === service.id
          : s.route === 'DIY' && !s.workspace && !s.service)
      );
    });
    await visible('Review changes');
    await visible(title);
    await visible('No other findings, invitations, charges or release.');
    const s = preview.steps[0];
    check(preview.steps.length === 1 && s.title === title && s.ref === 's1');
    if (workspace) {
      check(
        s.workspace === workspace.id &&
          s.service === service.id &&
          s.createMilestone &&
          !s.selected.length
      );
      await visible(/One new milestone.*No findings selected/);
      await visible('Me \u00b7 ' + workspace.name + ' / ' + service.name);
    } else {
      check(s.route === 'DIY' && !s.workspace);
      await visible(/Do it yourself/);
    }
    const approve = button('Approve selected work');
    check(await approve.isDisabled());
    await main.getByRole('checkbox', { name: 'Include s1' }).check();
    if (!j.flags.execution) {
      check(await approve.isDisabled());
      await back();
      console.log('SKIP apply and proof: execution disabled');
      return;
    }
    const approved = await save(
      'Approve selected work',
      'approve',
      d => d.preview === j.version && same(d.selected, ['s1'])
    );
    check(approved.ceiling === 0 && same(approved.steps, preview.steps));
    await visible('Confirm work');
    await visible(title);
    await save('Apply approved changes', 'apply', d => d.approval === j.version);
    await visible('Work saved');
    await reload();
    await visible(title);
    const receipt = latest('apply').data.receipts.s1;
    if (workspace) {
      check(
        receipt.state === 'assigned' &&
          receipt.workspace === workspace.id &&
          uuid.test(receipt.module) &&
          receipt.milestones.length === 1 &&
          !receipt.risks.length
      );
      return receipt;
    }
    check(receipt.state === 'brief-ready' && !receipt.workspace);
    await click('Check the result');
    await click('Add a new observation');
    await select(/What did you check/, 'Demand');
    const text = 'Simulated studio completed a second checklist';
    await fill({ text, source: 'Synthetic repeat trial', limits: 'One simulation' });
    await save('Save evidence', 'fact');
    await step('Check the result');
    await select(/Which task/, title + ' \u00b7 ' + proof);
    await select(/Evidence after assignment/, text);
    await select(/Outcome/, 'Fixed');
    await fill({ coverage: 'Same synthetic version, repeat checklist' });
    await main.getByRole('checkbox', { name: /I checked the same version/ }).check();
    const review = await save('Record my review', 'proof');
    check(review.status === 'fixed' && review.comparable && !j.outstanding.length);
    console.log('PASS DIY approval, persisted brief and proof');
  }
  await work();

  if (config.workspace && j.flags.execution && j.choices.services.length) {
    stage = 'empty product workspace';
    await step('Plan the work');
    await link('Create a workspace').click();
    await visible(/No workspace has been started for this product yet/);
    await click('Create workspace');
    const workspaceName = 'Synthetic workspace ' + tag;
    await main.getByRole('textbox', { name: 'Workspace name' }).fill(workspaceName);
    gate.allow('workspace', api + '/workspaces', d =>
      same(d, {
        productProfileId: product,
        name: workspaceName,
        status: 'ACTIVE_DELIVERY',
      })
    );
    const [created] = await Promise.all([response('/workspaces', 'POST'), click('Create')]);
    const ws = await json(created);
    check(
      uuid.test(ws.id) &&
        ws.name === workspaceName &&
        ws.packageInstance.productProfile.id === product
    );
    const details = '/products/' + product;
    const target = details + '?tab=workspaces&workspace=' + ws.id;
    await p.waitForURL(app + target);
    await visible(workspaceName);
    await goto(details);
    const entry = link('Review my next decision');
    check((await entry.getAttribute('href')) === path());
    await read(() => entry.click());
    check(j.choices.workspaces.length === 1 && j.choices.workspaces[0].id === ws.id);
    const service = j.choices.services[0];
    const receipt = await work(ws, service);
    stage = 'workspace service and milestone readback';
    const open = link('Open workspace');
    check((await open.getAttribute('href')) === target);
    const root = '/workspaces/' + ws.id;
    const [modules, milestones] = await Promise.all([
      response(root + '/services').then(json),
      response(root + '/milestones').then(json),
      open.click(),
    ]);
    check(
      modules.length === 1 &&
        modules[0].id === receipt.module &&
        modules[0].serviceModule.id === service.id
    );
    check(milestones.length === 1 && milestones[0].id === receipt.milestones[0]);
    await visible(workspaceName);
    await read(() => goto(path()));
    await visible(goal);
    check(j.outstanding.length === 1);
    console.log('PASS workspace service, milestone and no findings');
  } else {
    console.log(
      config.workspace ? 'SKIP workspace: no execution or service' : 'SKIP workspace: not requested'
    );
  }

  await step('Record your decision');
  await visible(/This records your decision. It does not release the product/);
  await fill({
    reason: 'Wait for repeat use',
    limits: 'No customer access',
    responder: 'Synthetic founder',
    exceptions: 'None',
    next: new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10),
  });
  await main.getByRole('checkbox', { name: /Show a reminder here/ }).check();
  await save(
    'Confirm and record decision',
    'decision',
    d => d.outcome === 'hold' && d.confirm && d.reminder
  );
  await visible(/Decision: Hold/);
  await visible(/Reminder set for/);
  await step('Review pilot results');
  await fill({
    source: 'Synthetic pilot',
    eligible: 4,
    repeated: 1,
    minutes: 15,
    capacity: 60,
    incidents: 0,
    notes: 'Three simulated studios did not return',
  });
  await save('Compare with my decision', 'followup');
  await visible('Ask why customers did not return.');
  await layout(phone);
  await reload();
  await visible(/Decision: Revisit/);
  await visible('Ask why customers did not return.');
  check(!j.reminder && !j.activity.length && !latest('assistance'));
  await step('Decision history');
  await click(/^1\. Your next decision/);
  await visible(goal);
  await layout(phone);
  console.log('PASS capacity, product, hold, reassessment and phone history');
}

async function run() {
  const args = process.argv.slice(2);
  if (!args.length || args.includes('--help')) {
    console.log(usage);
    return;
  }
  const config = options(args, process.env);
  stage = 'owner credentials (see --help)';
  const owner = credentials(process.env);
  gate = guard(config);
  stage = 'Chromium setup';
  const { chromium } = require('playwright');
  const browser = await chromium.launch({
    ...(process.env.JOURNEY_CHROMIUM ? { executablePath: process.env.JOURNEY_CHROMIUM } : {}),
  });
  try {
    const context = await browser.newContext({
      viewport: desktop,
      serviceWorkers: 'block',
      locale: 'en-US',
    });
    await context.route('**/*', route => gate.route(route, context));
    const page = await context.newPage();
    if (process.env.JOURNEY_DIAGNOSTICS === '1') {
      page.on('response', r => {
        const url = new URL(r.url());
        if (url.origin === new URL(config.api).origin && url.pathname.startsWith('/api/journeys'))
          console.log(
            r.request().method(),
            r.status(),
            url.pathname.endsWith('/assist') ? 'assistance' : 'journey'
          );
      });
    }
    page.setDefaultTimeout(22000);
    page.once('pageerror', () => {
      stage = 'browser error during ' + stage;
      void context.close().catch(() => {});
    });
    await journey(page, config, owner);
    gate.verify();
    check(!page.isClosed() && gate.count() === (config.mode === 'ai' ? 4 : 0));
  } finally {
    await browser.close();
  }
  console.log('PASS', config.mode, '| journey AI submissions:', gate.count());
}

// Browser errors, action logs, URLs and page text can all include private data.
run().catch(error => {
  const line = String(error.stack)
    .split('\n')
    .find(x => x.includes('journey-live.cjs:'));
  console.error('Check location', line?.match(/journey-live\.cjs:\d+/)?.[0], error.name);
  console.error(
    'STOP at',
    stage,
    '| journey AI submissions:',
    gate?.count() ?? 0,
    gate?.blocked() ? '| Unexpected request or transport failure.' : '',
    '| Check saved state before any further action.'
  );
  process.exitCode = 1;
});
