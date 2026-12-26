const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
module.exports = async function reviewFlow({ browser, page, api, owner, desktop, phone, errors }) {
  const { product, workspace, service, review } = JSON.parse(process.env.GROUP14);
  const dir = path.resolve('../tmp/group-14-review');
  fs.mkdirSync(dir, { recursive: true });
  const url = '/journeys?product=' + product,
    productUrl = '/products/' + product;
  const read = () => api(owner, url);
  async function write(kind, data) {
    const j = await read();
    return api(owner, j.id ? '/journeys/' + j.id : url, {
      version: j.version,
      command: crypto.randomUUID(),
      kind,
      data,
    });
  }
  const revision = '6c2adca' + 'b'.repeat(33);
  await write('goal', {
    goal: 'Can the shared report handle pilot traffic?',
    constraints: 'No downtime',
    audience: 'Pilot teams',
    milestone: 'Private pilot',
    geography: 'UK',
    revision,
  });
  const title = 'Shared reports load the entire history';
  const issue = 'Every shared report loads all past versions to display just the latest one.';
  const other = 'Local queue retries are disabled during development';
  const task = 'Read only the latest report';
  const proof = 'Confirm that one request reads one row and still shows the latest report.';
  await write('finding', { review, step: 0, index: 0, text: issue });
  await write('finding', { review, step: 1, index: 0, text: other });
  const fields = { assignee: 'Me', dependsOn: [], evidenceRefs: ['e2'] };
  const preview = await write('preview', {
    steps: [
      {
        ...fields,
        ref: 't1',
        kind: 'fix',
        title: task,
        proof,
        workspace,
        service,
        route: 'workspace',
        risks: [],
      },
      {
        ...fields,
        ref: 't2',
        kind: 'test',
        route: 'DIY',
        title: 'Compare loading times',
        proof: 'Time the same shared link before and after the change.',
      },
    ],
  });
  const approval = await write('approve', { preview: preview.version, selected: ['t1', 't2'] });
  const apply = await write('apply', { approval: approval.version });
  let journal = await read();
  assert.equal(journal.linkedServices[apply.version + ':t1'].workspace, workspace);
  assert.equal(journal.outstanding.length, 2);
  const source = { provider: 'GITHUB', repository: 'example/review', revision, files: [] };
  const update = (topic, path, line, title, reason, impact, recommendation, verify) => ({
    topic,
    focus: [],
    findings: [
      {
        path,
        line,
        title,
        reason,
        impact,
        recommendation,
        verify,
        priority: 'medium',
        confidence: 'high',
        service: 'Database optimization',
      },
    ],
  });
  const report = {
    ref: review,
    productId: product,
    source,
    started: true,
    archived: false,
    outcome: 'completed',
    jobState: 'completed',
    reviewAreas: ['PERFORMANCE', 'RELIABILITY'],
    expiresAt: Date.now() + 3600000,
    mode: 'SOURCE',
    timeline: [],
    sourceUpdates: [
      update(
        'PERFORMANCE',
        'api/ShareReport.java',
        84,
        title,
        issue,
        'As reports accumulate, customers may wait longer to open a shared link.',
        'Fetch only the most recent report for the selected product.',
        proof
      ),
      update(
        'RELIABILITY',
        'dev/LocalQueue.java',
        25,
        other,
        'Local settings only.',
        'A failed local job may need a manual restart.',
        'Review the development settings.',
        'Retry a failed local job.'
      ),
    ],
  };
  for (const [device, size] of [
    ['desktop', desktop],
    ['mobile', phone],
  ]) {
    const p = await page(browser, owner, size);
    let third = false;
    const suggestion = update(
      'RELIABILITY',
      'dev/Preview.java',
      25,
      'Preview queue requires manual restart',
      'Development only.',
      'A preview can stall.',
      'Restart the preview queue.',
      'Reopen a preview.'
    );
    p.setDefaultTimeout(30000);
    await p.route('**/api/scanner/reviews**', route => {
      const u = new URL(route.request().url());
      if (u.origin !== new URL(p.url()).origin || route.request().method() !== 'GET')
        return route.abort();
      return route.fulfill({
        json: u.pathname.endsWith('/' + review)
          ? {
              ...report,
              sourceUpdates: third ? [...report.sourceUpdates, suggestion] : report.sourceUpdates,
            }
          : u.pathname.endsWith('repositories')
            ? {
                enabled: true,
                repositories: [
                  {
                    id: 'repo',
                    provider: 'GITHUB',
                    name: source.repository,
                    revision,
                    branch: 'main',
                  },
                ],
              }
            : { available: false, choices: [], recent: [report], source },
      });
    });
    const txt = s => p.getByText(s, { exact: true }).filter({ visible: true }).first();
    const click = s => txt(s).click();
    const see = s => txt(s).waitFor();
    const snap = async name => {
      await p.evaluate(() => document.fonts.ready);
      // Full-page screenshots otherwise paint the sticky chat dock across the middle of the image.
      const height = await p.evaluate(() => document.documentElement.scrollHeight);
      await p.setViewportSize({ ...size, height: Math.max(height, size.height) });
      await p.mouse.move(0, 0);
      await p.evaluate(() => {
        scrollTo(0, 0);
        document.activeElement?.blur();
      });
      await p.waitForTimeout(450);
      assert(
        await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
        name + ' overflow'
      );
      await p.screenshot({
        path: path.join(dir, name + '-' + device + '.png'),
        animations: 'disabled',
        fullPage: true,
      });
      await p.setViewportSize(size);
    };
    try {
      await p.goto(productUrl);
      await see('Review finding');
      await snap('product');
      await click('Review finding');
      await see('Work and verification');
      await click('Product details');
      await p.goto(productUrl + '?tab=findings');
      await see('Review finding');
      await see(title);
      await see('11 open · 0 fixed');
      await snap('review');
      await click('View all 11');
      await see('11 of 11 findings');
      await see(other);
      await snap('queue');
      const group = p.locator('summary').filter({ hasText: 'Large source files' });
      await group.click();
      assert.equal(await p.getByRole('link', { name: /Large source file/ }).count(), 9);
      await click(title);
      await see('Work and verification');
      await snap('finding');
      await click('Findings');
      await see('11 of 11 findings');
      await p.waitForFunction(() =>
        document.activeElement?.textContent?.includes('Shared reports load the entire history')
      );
      await click(title);
      await click('Review assignment and expert help');
      await see('Who will handle this?');
      await snap('fix');
      await click('Finding');
      await see('Work and verification');
      await click('Verify fix');
      await see('Verify the fix');
      await see('Check fix with Codex');
      await snap('check');
      await click('Back to finding');
      await see('Work and verification');
      await click('Pilot readiness');
      await see('Open finding');
      await see(issue);
      await snap('work');
      await click('Open finding');
      await see('Work and verification');
      await p.getByRole('link', { name: 'Workspace', exact: true }).click();
      await p.getByRole('link', { name: 'View all findings', exact: true }).click();
      await see(issue);
      assert.equal(await txt(other).count(), 0);
      await p.getByRole('combobox').filter({ hasText: 'All services' }).click();
      await p.getByRole('option', { name: 'Database optimization' }).click();
      await p.waitForURL(u => u.searchParams.get('scope') === service);
      await see(issue);
      await snap('assigned');
      await click(issue);
      await click('Workspace findings');
      await p.waitForURL(u => u.searchParams.get('scope') === service);
      await click(issue);
      await click('View service');
      await see('Linked findings');
      await see(issue);
      await click(issue);
      await see('Work and verification');
      await click('Service details');
      await see('Linked findings');
      await click(issue);
      await click('Milestone');
      await see('Outputs');
      await click(issue);
      await see('Work and verification');
      await click('Milestone details');
      await see('Outputs');
      await click(issue);
      await click('Ask LoomAI');
      await see('Send selected context to LoomAI');
      const selected = p.getByRole('checkbox', { name: /Every shared report/ });
      assert(await selected.isChecked());
      assert(!(await p.getByRole('checkbox', { name: /Local queue/ }).isChecked()));
      await selected.uncheck();
      const send = txt('Send selected context to LoomAI');
      assert(await send.isDisabled());
      await selected.check();
      await snap('ask');
      if (device === 'desktop') {
        await send.click();
        await see('Preparing your recommendation');
      } else await click('View response');
      await see('The page reads older reports that it never displays.');
      await snap('answer');
      await click('Review next step');
      await see('Work to verify');
      await see(task);
      await see('Compare loading times');
      await p.goto(productUrl + '?tab=findings&view=risks');
      await click(other);
      await click('Choose who can help');
      await click('Work with my team');
      await see('Plan the fix');
      await see('Linked finding: ' + other);
      await snap('team');
      for (const width of [320, 375]) {
        await p.setViewportSize({ width, height: 812 });
        await p.waitForTimeout(240);
        assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      }
      if (device === 'mobile') {
        await p.setViewportSize(size);
        await p.getByRole('combobox', { name: 'Service', exact: true }).click();
        await p.getByRole('option', { name: 'Database optimization' }).click();
        await p
          .getByLabel('What would prove it worked?', { exact: false })
          .first()
          .fill('Retry a staged job and confirm the result.');
        await click('Preview changes');
        await see('Approve selected work');
        assert(await txt('Approve selected work').isDisabled());
        await p.getByRole('checkbox', { name: 'Include s1' }).check();
        await click('Approve selected work');
        await click('Apply approved changes');
        await see('Check this task');
        const receipt = (await read()).entries.at(-1).data.receipts.s1;
        assert.equal(receipt.module, apply.data.receipts.t1.module);
        assert.equal(receipt.milestones.length, 0);
        third = true;
        const reopen = async () => {
          await p.goto(productUrl + '?tab=findings&view=risks');
          await click('Preview queue requires manual restart');
        };
        await reopen();
        await click('Set aside');
        await see('AI suggestion · Set aside');
        await reopen();
        await click('Dismiss');
        await see('AI suggestion · Dismissed');
        await reopen();
        await click('Restore suggestion');
        await see('AI suggestion · Needs your review');
        await reopen();
        await click('Review and accept');
        await click('Save finding');
        await see('Accepted AI finding · Not assigned');
      }
      console.log('PASS review flow ' + device);
    } catch (e) {
      console.error(e.message, p.url(), (await p.locator('body').innerText()).slice(-1350), errors);
      throw e;
    } finally {
      await p.close();
    }
  }
  journal = await read();
  assert.equal(journal.activity.length, 1);
  assert.equal(journal.outstanding.length, 3);
  assert.deepEqual(errors, []);
};
