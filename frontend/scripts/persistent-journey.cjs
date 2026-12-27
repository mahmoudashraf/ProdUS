// Local test identities only. Browser requests are forwarded unchanged to the test Spring server.
const { chromium } = require('@playwright/test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const port = Number(process.argv[2]);
assert(Number.isInteger(port) && port > 0);
const server = 'http://127.0.0.1:' + port;
const origin = 'http://127.0.0.1:' + Number(process.env.JOURNEY_UI_PORT || 3478);
const [owner, peer, other, admin] = ['PRODUCT_OWNER', 'SPECIALIST', 'ADVISOR', 'ADMIN'].map(k =>
  JSON.parse(process.env[k] || 'null')
);
const dir = path.resolve('../tmp/persistent-journey');
fs.mkdirSync(dir, { recursive: true });
async function api(actor, url, data, method = data ? 'POST' : 'GET') {
  const r = await fetch(server + '/api' + url, {
    method,
    headers: { Authorization: 'Bearer ' + actor.token, 'Content-Type': 'application/json' },
    body: data && JSON.stringify(data),
    redirect: 'error',
  });
  if (!r.ok)
    throw Error(method + ' ' + url + ' ' + r.status + ' ' + (await r.text()).slice(0, 250));
  return r.json();
}
const journal = () => api(owner, '/journeys');
const send = async (kind, data) => {
  const j = await journal();
  return api(owner, '/journeys' + (j.id ? '/' + j.id : ''), {
    command: crypto.randomUUID(),
    kind,
    version: j.version,
    data,
  });
};
const phone = { width: 390, height: 844 },
  desktop = { width: 1360, height: 844 };
const errors = [];
async function page(browser, actor, viewport) {
  const p = await browser.newPage({
    baseURL: origin,
    viewport,
    serviceWorkers: 'block',
    reducedMotion: 'reduce',
  });
  // A cold local Next compilation can outlast the first navigation.
  p.setDefaultTimeout(60000);
  p.on('requestfailed', r => {
    if (new URL(r.url()).pathname.startsWith('/api/'))
      console.log('Failed', r.method(), new URL(r.url()).pathname, r.failure().errorText);
  });
  p.on('pageerror', e => errors.push(e.message));
  p.on('response', r => {
    if (r.status() >= 400) console.log('HTTP', r.status(), new URL(r.url()).pathname);
  });
  await p.addInitScript(({ user, token, id }) => {
    localStorage.setItem('mock_user', JSON.stringify({ ...user, id }));
    localStorage.setItem('mock_token', token);
  }, actor);
  await p.route('**/*', async route => {
    const u = new URL(route.request().url());
    if (u.origin !== origin) return route.abort();
    if (!u.pathname.startsWith('/api/')) return route.continue();
    const req = route.request();
    if (u.pathname.endsWith('/repo-signals/refresh'))
      errors.push('Unexpected repository summary write');
    const res = await fetch(server + u.pathname + u.search, {
      method: req.method(),
      redirect: 'error',
      body: req.postDataBuffer() || undefined,
      headers: {
        'content-type': req.headers()['content-type'] || 'application/json',
        authorization: 'Bearer ' + actor.token,
      },
    });
    const body = await res.text();
    if (req.method() !== 'GET' || res.status >= 400)
      console.log(req.method(), u.pathname, res.status, res.ok ? '' : body.slice(0, 160));
    return route.fulfill({
      status: res.status,
      body,
      contentType: res.headers.get('content-type') || 'application/json',
    });
  });
  return p;
}
async function capture(p, name) {
  for (const [label, size] of [
    ['desktop', desktop],
    ['phone', phone],
  ]) {
    await p.setViewportSize(size);
    await p.evaluate(() => window.scrollTo(0, 0));
    await p.waitForTimeout(450);
    assert(
      await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      name + ' overflow'
    );
    await p.screenshot({ path: path.join(dir, name + '-' + label + '.png') });
  }
  for (const width of [320, 375]) {
    await p.setViewportSize({ width, height: 812 });
    await p.waitForTimeout(250);
    assert(
      await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      name + ' overflow at ' + width
    );
  }
  await p.setViewportSize(phone);
}
const see = (p, name) => p.getByText(name, { exact: true }).first().waitFor();
const click = (p, name) => p.getByText(name, { exact: true }).first().click();
const inDays = days => new Date(Date.now() + days * 86400000).toISOString().slice(0, 10);
const due = inDays(14);
async function run() {
  const browser = await chromium.launch({ channel: 'chrome' });
  let p;
  try {
    if (process.env.PEER_TEAMS_PRODUCT)
      return await require('./peer-teams.cjs')({browser, page, api, owner, peer, other, admin, desktop, phone, errors});
    if (process.env.SHARED_MILESTONE_PRODUCT)
      return await require('./milestone-contributions.cjs')({browser, page, api, owner, peer, other, admin, desktop, phone, errors});
    if (process.env.TALENT_PRODUCT)
      return await require('./talent-flow.cjs')({browser, page, api, owner, peer, other, admin, desktop, phone, errors});
    if (process.env.INBOX_PRODUCT)
      await require('./finding-delivery.cjs')({browser, page, api, owner, peer, desktop, phone, errors});
    if (process.env.GROUP14)
      return await require('./review-flow.cjs')({browser, page, api, owner, desktop, phone, errors});
    if (process.env.DELIVERY) {
      const { product, finding, service } = JSON.parse(process.env.DELIVERY);
      const productUrl = '/products/' + product;
      const w = await api(owner, '/workspaces', {
        productProfileId: product,
        name: 'Booking pilot',
      });
      const prefix = '/workspaces/' + w.id;
      const rows = async url => (await api(owner, url)).groups.flatMap(g => g.risks);
      const risk = (await rows('/scanner/products/' + product + '/risks/current')).find(
        r => r.id === finding
      );
      assert(risk);
      const original = await api(owner, productUrl);
      const change = productUrl + '?expectedUpdatedAt=' + encodeURIComponent(original.updatedAt);
      const updated = { ...original, summary: 'Bookings with a deposit' };
      await api(owner, change, updated, 'PUT');
      await assert.rejects(api(owner, change, original, 'PUT'), /409/);
      assert.equal((await api(owner, productUrl)).summary, updated.summary);
      const priorities = '/scanner/portfolio?products=' + product;
      assert.equal((await api(owner, priorities))[0].finding, finding);
      assert.deepEqual(await api(other, priorities), []);
      p = await page(browser, owner, desktop);
      const previewSignals = await api(owner, productUrl + '/repo-signals');
      assert(previewSignals.signals.length && !previewSignals.refreshedAt);
      await p.goto(productUrl + '?tab=findings');
      await click(p, 'Review blocker');
      await see(p, 'Review service');
      assert(!(await api(owner, productUrl + '/repo-signals')).refreshedAt);
      const savedSignals = await api(owner, productUrl + '/repo-signals/refresh', {});
      assert(savedSignals.refreshedAt);
      const reread = await api(owner, productUrl + '/repo-signals');
      assert(reread.refreshedAt);
      assert.deepEqual(
        reread.signals.map(s => s.id).sort(),
        savedSignals.signals.map(s => s.id).sort()
      );
      await capture(p, 'finding');
      await click(p, 'Review service');
      const choice = p.getByRole('combobox', { name: 'Workspace' });
      await choice.click();
      await p.getByRole('option', { name: 'Booking pilot' }).click();
      await click(p, 'Add service & finding');
      await click(p, 'Open workspace');
      await see(p, 'Change service');
      assert.equal(new URL(p.url()).searchParams.get('finding'), finding);
      const responsible = p.getByRole('combobox', { name: /Responsible person/ });
      await responsible.click();
      const assignment = p.waitForResponse(
        r => r.url().endsWith('/risks/' + finding + '/owner') && r.request().method() === 'PUT'
      );
      await p.getByRole('option').filter({ hasNotText: 'Unassigned' }).first().click();
      assert.equal((await assignment).status(), 200);
      await p.reload();
      await see(p, 'Change service');
      await capture(p, 'delivery');
      const current = (await rows(prefix + '/scanner/risks/current')).find(r => r.id === finding);
      assert.equal(current.recommendedModule.id, service);
      assert.equal(current.owner.id, owner.id);
      await assert.rejects(api(other, prefix + '/scanner/risks/current'), /403|404/);
      console.log('PASS finding, service, workspace, owner and access check');
      const mine = '/expert-network/assignments?page=0';
      assert((await api(owner, mine)).items.some(i => i.id === finding && i.workspace === w.id));
      const participant = await api(owner, prefix + '/participants', {
        userId: peer.id,
        role: 'SPECIALIST',
      });
      await api(
        owner,
        prefix + '/scanner/risks/' + finding + '/owner',
        { ownerUserId: peer.id },
        'PUT'
      );
      assert((await api(peer, mine)).items.some(i => i.id === finding));
      const chat = await api(owner, prefix + '/chat/messages', {
        body: 'Review this finding',
        mentionedRiskIds: [finding],
      });
      const conversations = '/expert-network/conversations';
      const thread = conversations + '/' + chat.threadId;
      assert.equal((await api(peer, thread)).id, chat.threadId);
      const milestone =
        (await api(owner, prefix + '/milestones')).find(m => m.title.includes('Performance')) ||
        (await api(owner, prefix + '/milestones'))[0];
      assert(milestone);
      const outputs = '/workspaces/milestones/' + milestone.id + '/deliverables';
      const example = {
        title: 'Peak booking timing',
        evidence: 'Local example: first ten bookings measured.',
        status: 'SUBMITTED',
      };
      const submitted = await api(peer, outputs, example);
      const accept = '/workspaces/deliverables/' + submitted.id;
      const approval = { ...example, status: 'ACCEPTED' };
      await assert.rejects(api(peer, accept, approval, 'PUT'), /403/);
      assert.equal((await api(owner, accept, approval, 'PUT')).status, 'ACCEPTED');
      const engine = '/productization-engine';
      const criteria = await api(
        owner,
        engine + '/milestones/' + milestone.id + '/criteria/generate',
        {}
      );
      assert(criteria.length);
      for (const c of criteria) {
        const review = engine + '/criteria/' + c.id + '/reviews';
        const decision = {
          decision: 'APPROVE',
          note: 'Reviewed the local timing note, not a fix verification.',
        };
        await assert.rejects(api(owner, review, decision), /400|409/);
        for (const proof of c.evidenceRequirements)
          await api(
            owner,
            engine + '/evidence-requirements/' + proof.id,
            { status: 'ATTACHED', evidenceReference: submitted.id },
            'PUT'
          );
        await api(owner, review, decision);
      }
      assert(
        (await api(owner, prefix + '/milestones')).some(
          m => m.id === milestone.id && m.status === 'ACCEPTED'
        )
      );
      assert.equal(
        (await rows(prefix + '/scanner/risks/current')).find(r => r.id === finding).currentState,
        'NEW'
      );
      const specialist = await page(browser, peer, phone);
      await specialist.goto('/expert-network/work');
      await see(specialist, risk.title);
      await capture(specialist, 'assignments');
      await specialist.close();
      await api(owner, '/workspaces/participants/' + participant.id, { active: false }, 'PUT');
      assert(!(await api(peer, mine)).items.some(i => i.id === finding));
      assert(!(await api(peer, conversations)).some(i => i.id === chat.threadId));
      for (const path of [thread, prefix + '/chat', prefix + '/scanner/risks/current'])
        await assert.rejects(api(peer, path), /403|404/);
      for (const action of ['messages', 'mute', 'read'])
        await assert.rejects(
          api(peer, thread + '/' + action, { body: 'No longer assigned' }),
          /403|404/
        );
      await assert.rejects(api(peer, outputs), /403|404/);
      assert.equal((await api(peer, '/journeys/inbox'))[0].state, 'agreed');
      const record = () => api(owner, '/journeys?product=' + product);
      const log = async (kind, data) => {
        const j = await record();
        return api(owner, '/journeys/' + j.id, {
          command: crypto.randomUUID(),
          version: j.version,
          kind,
          data,
        });
      };
      const scope = (await record()).releaseScope;
      assert.equal(scope.blockers, 1);
      assert.equal(scope.revisions.length, 1);
      const recovery = await log('fact', {
        code: scope.code,
        topic: 'recovery',
        kind: 'observed',
        direction: 'supports',
        date: new Date().toISOString().slice(0, 10),
        text: 'Booking rollback rehearsed',
        source: 'Local exercise',
        limits: 'Pilot only',
      });
      const pilot = {
        scopeVersion: scope.version,
        outcome: 'limited-pilot',
        confirm: true,
        next: due,
        recovery: recovery.version,
        reason: 'Try with one studio only',
        limits: 'One booking at a time',
        responder: 'Founder',
        exceptions: 'Peak timeouts remain open',
      };
      await assert.rejects(log('decision', { ...pilot, scopeVersion: 'older' }), /409/);
      await assert.rejects(log('decision', { ...pilot, outcome: 'proceed' }), /400/);
      await log('decision', pilot);
      await p.goto(productUrl + '/journey?step=decision');
      await see(p, 'Review findings');
      await capture(p, 'decision');
      const findingsLink = p.getByRole('link', { name: 'Review findings' }).first();
      await findingsLink.focus();
      await p.keyboard.press('Enter');
      await p.waitForURL(
        url => url.pathname === productUrl && url.searchParams.get('tab') === 'findings'
      );
      await p.goBack();
      await see(p, 'Review findings');
      assert.equal((await record()).safeSummary.outcome, 'limited-pilot');
      assert.equal((await record()).safeSummary.releaseVerified, false);
      console.log('PASS scoped work, network chat removal and independent consultation');
      const report = await api(
        owner,
        '/productization-engine' + productUrl + '/launch-readiness-report',
        {}
      );
      const wr = await api(
        owner,
        '/productization-engine' + prefix + '/launch-readiness-report',
        {}
      );
      assert(!report.workspaceId && wr.workspaceId === w.id && wr.id !== report.id);
      const share = productUrl + '/share-links';
      const draft = {
        title: 'Pilot summary',
        visibleSections: ['PRODUCT_SUMMARY', 'LAUNCH_STATUS'],
        reportId: wr.id,
        expiresAt: inDays(7) + 'T12:00:00',
      };
      const preview = await api(owner, share + '/preview', draft);
      const link = await api(owner, share + '/snapshots', {
        ...draft,
        previewVersion: preview.version,
      });
      const read = () => fetch(server + '/api/public/product-shares/' + link.token);
      const reader = await read();
      assert.equal(reader.status, 200);
      const pageData = await reader.json();
      assert.equal(pageData.source.id, wr.id);
      assert(!JSON.stringify(pageData).includes('payment links'));
      await api(owner, share + '/' + link.id, undefined, 'DELETE');
      assert.equal((await read()).status, 404);
      console.log('PASS separate reports, frozen preview, public projection and revocation');
      const cleanup = '/scanner/admin/storage/retention';
      await assert.rejects(api(owner, cleanup, { dryRun: true }), /403/);
      const old = await api(admin, cleanup, { dryRun: true });
      const latest = await api(admin, cleanup, { dryRun: true });
      assert.equal(latest.candidateCount, 0);
      const confirm = previewId => api(admin, cleanup, { dryRun: false, previewId });
      await assert.rejects(confirm(old.previewId), /400|409/);
      assert.equal((await confirm(latest.previewId)).candidateCount, 0);
      await assert.rejects(confirm(latest.previewId), /400|409/);
      const team = await api(peer, '/teams', { name: 'Studio support', active: true });
      const application = await api(other, '/teams/' + team.id + '/join-requests', {
        message: 'Join as advisor',
      });
      const review = (actor, status) =>
        api(actor, '/teams/join-requests/' + application.id, { status }, 'PUT');
      await assert.rejects(review(other, 'APPROVED'), /403/);
      assert.equal((await review(other, 'CANCELLED')).status, 'CANCELLED');
      await assert.rejects(review(peer, 'APPROVED'), /400|409/);
      const trials = '/expert-network/trials';
      const trial = await api(peer, trials, {
        title: 'Private team work',
        teamId: team.id,
        scope: 'Private offer',
      });
      assert((await api(peer, trials)).some(t => t.id === trial.id));
      for (const path of [trials, '/expert-network/home'])
        assert(!JSON.stringify(await api(other, path)).includes(trial.id));
      assert.deepEqual(errors, []);
      console.log('PASS admin preview, advisor withdrawal, scoped team records');
      return;
    }
    const current = await journal();
    if (!current.id)
      await send('goal', {
        goal: 'Should studios collect deposits at booking?',
        constraints: 'One weekend',
        revision: 'first',
        audience: 'Photo studios',
        milestone: 'First paid booking',
        geography: 'UK',
      });
    p = await page(browser, owner, desktop);
    await p.goto('/journey?step=alternative');
    if (!(await journal()).entries.some(e => e.kind === 'fact')) {
      await click(p, 'Add evidence');
      for (const [k, v] of Object.entries({
        text: 'Studios use payment links for deposits.',
        source: 'Studio interview',
        limits: 'What would make them switch?',
      }))
        await p
          .locator('[name=' + k + ']')
          .first()
          .fill(v);
      await click(p, 'Save evidence');
    }
    await see(p, 'View source');
    await p.close();
    p = await page(browser, owner, phone);
    await p.goto('/journey?step=alternative');
    await see(p, 'Studios use payment links for deposits.');
    await capture(p, 'evidence');
    console.log('PASS evidence persisted in a new phone session');
    await click(p, 'Ask LoomAI');
    await p.getByRole('checkbox').first().check();
    await click(p, 'Send selected context to LoomAI');
    await see(p, 'Payment links already collect deposits. Switching costs are unknown.');
    await capture(p, 'assessment');
    await p.getByLabel('My next step').fill('Estimate reconciliation time with one studio.');
    await click(p, 'Save my next step');
    await see(p, 'Your next step: Estimate reconciliation time with one studio.');
    await p.reload();
    await see(p, 'Your next step: Estimate reconciliation time with one studio.');
    const savedVersion = (await journal()).version;
    for (const step of ['experiment', 'calculated']) {
      await p.goto('/journey?step=' + step);
      await see(p, 'Decision history');
      assert.equal((await journal()).version, savedVersion);
    }
    await capture(p, 'decision-history');
    console.log('PASS controlled assessment and read-only history for retired links');
    const own = await api(peer, '/journeys/offers/me');
    await api(peer, '/journeys/offers', {
      revision: own.revision,
      role: 'Operations specialist',
      mode: 'review',
      deliverable: 'Support estimate',
      language: 'English',
      window: '2 days',
      currency: 'GBP',
      basis: 'quote',
      terms: 'Consultation only',
      valid: due,
    });
    const offer = (await journal()).offers.find(o => o.recipient === peer.id);
    assert(offer);
    const preview = await send('brief', {
      mode: 'review',
      recipient: peer.id,
      offer: offer.revision,
      ceiling: 22000,
      question: 'How much support will bookings require?',
      output: 'Support estimate',
      due,
    });
    const sent = await send('send', { brief: preview.version });
    const id = sent.data.id;
    assert(!(await api(other, '/journeys/inbox')).some(x => x.id === id));
    assert(!JSON.stringify(await api(peer, '/journeys/inbox')).includes('payment links'));
    const founder = p;
    p = await page(browser, peer, desktop);
    await p.goto('/journey/inbox?request=' + id);
    await click(p, 'Prepare quote');
    await p
      .getByLabel('Scope and terms')
      .first()
      .fill('Estimate weekly support time and prepare refund checklist.');
    await p.getByLabel('All-in total').first().fill('180');
    await p.getByLabel('Quote expires').first().fill(inDays(7));
    await click(p, 'Review quote');
    await click(p, 'Send quote');
    await see(p, 'Edit quote');
    await capture(p, 'quote');
    await p.getByLabel('Account menu', { exact: true }).click();
    await click(p, 'Display settings');
    await see(p, 'Theme Customization');
    await p.keyboard.press('Escape');
    p = founder;
    await p.goto('/journey?step=responses&reply=' + id);
    await p.getByLabel('I agree to this scope and price').check();
    await capture(p, 'agreement');
    await click(p, 'Agree to this quote');
    await p.getByText('Agree to this quote', { exact: true }).waitFor({ state: 'detached' });
    const saved = (await journal()).briefs.find(b => b.id === id);
    assert.equal(saved.state, 'agreed');
    assert.equal(saved.quote.total, 18000);
    assert.equal((await api(peer, '/journeys/inbox')).find(x => x.id === id).state, 'agreed');
    assert.deepEqual(errors, []);
    console.log('PASS named specialist brief, unrelated account, GBP 180 agreement, no payment');
    const j = await journal();
    const start = await api(owner, '/products/setup', {});
    const repositoryUrl = 'https://github.com/team/studio';
    const { verification } = await api(owner, '/products/setup/verify', {
      productId: start.id,
      url: repositoryUrl,
      authorized: true,
    });
    const product = await api(owner, '/products', {
      name: 'Studio Bookings',
      summary: 'Deposits for studio bookings',
      repositoryUrl,
      verification,
      idea: j.id,
      ideaVersion: j.version,
    });
    const promoted = await api(owner, '/journeys?product=' + product.id);
    assert.equal(promoted.id, j.id);
    assert.equal(promoted.briefs[0].id, id);
    assert.equal((await journal()).id, null);
    console.log(
      'PASS repository verification receipt and promotion with original journal and quote'
    );
  } catch (e) {
    if (p && !p.isClosed())
      console.error(
        p.url().split('?')[0],
        (await p.locator('body').innerText()).slice(-900),
        errors
      );
    throw e;
  } finally {
    await browser.close();
  }
}
run().catch(e => {
  console.error(e);
  process.exitCode = 1;
});
