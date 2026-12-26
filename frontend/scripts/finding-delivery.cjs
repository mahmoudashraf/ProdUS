const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

module.exports = async function findingDelivery({
  browser,
  page,
  api,
  owner,
  peer,
  desktop,
  phone,
  errors,
}) {
  const product = process.env.INBOX_PRODUCT;
  const dir = path.resolve('../tmp/finding-delivery');
  fs.mkdirSync(dir, { recursive: true });
  const p = await page(browser, owner, desktop);
  p.on('response', r => {
    if (r.status() >= 500 && new URL(r.url()).pathname.startsWith('/api/'))
      errors.push(r.status() + ' ' + new URL(r.url()).pathname);
  });
  // This case has no active worker. Prove the saved finding needs no live report.
  await p.route('**/api/scanner/reviews**', route =>
    route.fulfill({
      json: { available: false, choices: [], recent: [], repositories: [] },
    })
  );
  const txt = name => p.getByText(name, { exact: true }).filter({ visible: true }).first();
  const row = 'Team reports load every previous version';
  const read = () => api(owner, '/journeys?product=' + product);
  const overview = () => p.goto('/products/' + product);
  const open = async () => {
    await p.goto('/products/' + product + '?tab=findings&view=risks');
    await txt(row).click();
  };
  async function snap(name) {
    for (const [device, size] of [
      ['desktop', desktop],
      ['mobile', phone],
      ['small', { width: 320, height: 812 }],
    ]) {
      await p.setViewportSize(size);
      await p.evaluate(() => {
        document.activeElement?.blur();
        window.scrollTo(0, 0);
      });
      await p.waitForTimeout(350);
      assert(
        await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
        name + ' overflow at ' + size.width
      );
      if (device !== 'small') {
        const height = await p.evaluate(() => document.documentElement.scrollHeight);
        await p.setViewportSize({ ...size, height: Math.max(height, size.height) });
        await p.waitForTimeout(200);
        await p.screenshot({ path: path.join(dir, name + '-' + device + '.png'), fullPage: true });
      }
    }
    await p.setViewportSize(phone);
  }
  try {
    assert.equal((await read()).id, null);
    await p.route('**/api/talent/match', route => route.fulfill({ json: [] }));
    await overview();
    await txt('No vetted match for this brief yet.').waitFor();
    assert.equal(await txt('Maya Lawson').count(), 0);
    await snap('no-match');
    await p.unroute('**/api/talent/match');
    await p.reload();
    await txt('Compare help').waitFor();
    await txt('Ask LoomAI about priorities').click();
    assert.equal((await read()).improvement.advice, undefined);
    await txt('Ask LoomAI').click();
    await txt('LoomAI recommends').waitFor();
    await p.reload();
    await txt('LoomAI recommends').waitFor();
    await txt('Maya Lawson').waitFor();
    assert.equal((await read()).id, null);
    await snap('overview');
    await txt('Why first?').click();
    await txt('api/TeamReports.java:84 · 7795546').waitFor();
    await snap('why');
    await txt('Use my team').click();
    await p.getByLabel('Workspace name').fill('Pilot readiness');
    await txt('Query optimization').waitFor();
    await snap('assign');
    await txt('Assign to workspace').click();
    await txt('Work and verification').waitFor();
    const j = await read();
    const applied = j.entries.at(-1);
    const link = j.linkedServices[applied.version + ':fix'];
    assert.equal(link.workspaceName, 'Pilot readiness');
    assert.equal(link.serviceName, 'Query optimization');
    assert.equal(applied.data.receipts.fix.milestones.length, 1);
    assert.equal(j.outstanding.length, 1);
    await p.reload();
    await txt('Verify fix').waitFor();
    await snap('assigned');
    await txt('Verify fix').click();
    await txt('Verify the fix').waitFor();
    await snap('verify');
    const scope = (await read()).releaseScope;
    assert.equal(scope.revisions[0].slice(0, 7), 'f34ca89');
    await api(owner, '/journeys/' + j.id, {
      version: j.version,
      command: crypto.randomUUID(),
      kind: 'fact',
      data: {
        code: scope.code,
        source: 'Test database',
        kind: 'observed',
        direction: 'supports',
        text: 'The first page returned 20 rows in descending order.',
        topic: 'delivery',
        limits: 'Test data only',
        date: new Date().toISOString().slice(0, 10),
      },
    });
    await p.reload();
    await p.getByRole('combobox', { name: /Evidence after assignment/ }).click();
    await p.getByRole('option', { name: /The first page returned/ }).click();
    assert.equal(await p.getByLabel(/Version checked/).inputValue(), scope.revisions[0]);
    await p
      .getByLabel('What did you verify?', { exact: false })
      .fill('Compared results with the latest 20 reports.');
    await p.getByRole('combobox', { name: /Outcome/ }).click();
    await p.getByRole('option', { name: 'Fixed', exact: true }).click();
    await p.getByRole('checkbox', { name: /I checked the same version/ }).check();
    const [result] = await Promise.all([
      p.waitForResponse(
        res => res.url().endsWith('/journeys/' + j.id) && res.request().method() === 'POST'
      ),
      txt('Record my review').click(),
    ]);
    assert.equal(result.status(), 200);
    assert.equal((await read()).outstanding.length, 0);
    await open();
    await p
      .getByText(/Confirmed manually/)
      .first()
      .waitFor();
    await snap('confirmed');
    await overview();
    await txt('Compare help').waitFor();
    await txt('1 of 3 verified').waitFor();
    assert.equal(await txt('LoomAI recommends').count(), 0);
    await txt('Compare help').click();
    await txt('Service brief').waitFor();
    assert.equal(
      await p.getByLabel('Desired outcome', { exact: false }).first().inputValue(),
      'Fetch reports in batches during export.'
    );
    await txt('Find a match').click();
    await txt('Choose Maya Lawson').waitFor();
    await snap('expert-match');
    await txt('Choose Maya Lawson').click();
    await txt('Send brief').click();
    await txt('Track request').waitFor();
    const requests = await api(owner, '/talent/requests');
    assert.equal(requests.length, 1);
    assert.equal(requests[0].finding, 'export-load');
    assert.equal(requests[0].fixService, 'Query optimization');
    assert.equal((await read()).outstanding.length, 0);
    const url = '/experts?view=requests&request=' + requests[0].id;
    const provider = await page(browser, peer, desktop);
    await provider.goto(url);
    await provider
      .getByLabel('Scope and deliverables')
      .fill('Batch queries and compare query plans for 100 reports.');
    await provider.getByLabel('Total (USD)').fill('420');
    await provider.getByRole('button', { name: 'Offer to deliver' }).click();
    await provider.getByText('Quote ready', { exact: true }).first().waitFor();
    await overview();
    await txt('Review quote').waitFor();
    await snap('quote');
    await txt('Review quote').click();
    await p.getByRole('combobox', { name: 'Workspace' }).click();
    await p.getByRole('option', { name: 'Create a workspace' }).click();
    await p.getByLabel('Workspace name').fill('Reporting improvements');
    await txt('Agree and assign').click();
    await txt('In delivery').waitFor();
    const agreement = await read();
    assert.equal(agreement.outstanding.length, 1);
    assert.equal(agreement.entries.at(-1).data.findingIdentity, 'export-load');
    assert.equal(
      agreement.linkedServices[agreement.outstanding[0]].workspaceName,
      'Reporting improvements'
    );
    assert.equal(agreement.entries.at(-1).data.receipts.fix.milestones.length, 1);
    const modules = await api(
      owner,
      '/packages/' + agreement.entries.at(-1).data.steps[0].packageId + '/modules'
    );
    assert.equal(modules.length, 1);
    assert.equal(modules[0].owner.id, peer.id);
    await provider.reload();
    await provider
      .getByLabel('Evidence of delivery')
      .fill('100 reports loaded in four queries instead of 100.');
    await provider.getByRole('button', { name: 'Submit evidence' }).click();
    await provider.getByText('Evidence ready', { exact: true }).first().waitFor();
    await provider.close();
    await overview();
    await txt('Review delivery').click();
    await p
      .getByLabel('What did you check', { exact: false })
      .fill('Reviewed the measured query counts.');
    await txt('Accept delivery').click();
    await txt('Delivery accepted').waitFor();
    assert.deepEqual((await read()).outstanding, agreement.outstanding);
    await overview();
    await txt('Delivery accepted').waitFor();
    await snap('delivery');
    await txt('See evidence').click();
    await txt('Back to overview').waitFor();
    await snap('progress');
    await txt('Back to overview').click();
    await txt('Verify fix').click();
    await txt('Verify the fix').waitFor();
    assert.deepEqual(errors, []);
    console.log('PASS saved chat finding, one-click assignment, reopen and verification');
  } catch (e) {
    console.error(e.message, p.url(), (await p.locator('body').innerText()).slice(-1600), errors);
    throw e;
  } finally {
    await p.close();
  }
};
