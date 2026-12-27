// Local test identities only. Create the fixture through the application, then use three isolated browsers.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
module.exports = async function ({
  browser,
  page,
  api,
  owner,
  peer,
  other,
  admin,
  desktop,
  phone,
  errors,
}) {
  const output = process.env.TALENT_OUTPUT || path.resolve('../tmp/contribution-proof');
  fs.mkdirSync(output, { recursive: true });
  const product = process.env.SHARED_MILESTONE_PRODUCT;
  const endpoint = 'http://127.0.0.1:' + Number(process.argv[2]) + '/api';
  async function call(actor, route, body) {
    return fetch(endpoint + route, {
      method: body ? 'POST' : 'GET',
      redirect: 'error',
      headers: {
        authorization: 'Bearer ' + actor.token,
        'content-type': 'application/json',
      },
      body: body ? JSON.stringify(body) : undefined,
    });
  }
  const space = await api(owner, '/workspaces', {
    productProfileId: product,
    name: 'Release checks',
  });
  const milestone = await api(owner, '/workspaces/' + space.id + '/milestones', {
    title: 'Reports ready for launch',
    description: 'Owner-only release notes',
    status: 'IN_PROGRESS',
  });
  const url =
    '/products/' +
    product +
    '?tab=workspaces&workspace=' +
    space.id +
    '&workspaceView=proof&workspaceProofView=steps&milestone=' +
    milestone.id;
  const expertUrl = '/experts?view=workspace';
  const board = '/talent/contributions/milestones/' + milestone.id;
  const mine = '/talent/contributions/mine';
  for (const [actor, name, headline, skills] of [
    [peer, 'Maya Lawson', 'Database performance engineer', 'PostgreSQL, query plans'],
    [other, 'Sam Rivera', 'Quality engineer', 'Regression testing, reporting'],
  ]) {
    const me = await api(actor, '/talent/me');
    const listing = await api(actor, '/talent/applications', {
      team: false,
      name,
      headline,
      skills,
      portfolio: 'https://example.org/portfolio',
      experience: 'Reporting systems',
      capacity: 1,
      starts: new Date(Date.now() - 86400000).toISOString().slice(0, 10),
      until: new Date(Date.now() + 864000000).toISOString().slice(0, 10),
      currency: 'USD',
      services: [me.services[0].id],
      optedIn: true,
      revision: 0,
      submit: true,
    });
    for (const [action, revision] of [
      ['VERIFY', 1],
      ['ADD', 2],
    ]) {
      const r = await call(admin, '/talent/admin/' + listing.id, {
        action,
        revision,
        note: 'Local qualification',
      });
      assert.equal(r.status, 200);
    }
  }
  const root = await page(browser, owner, desktop);
  const maya = await page(browser, peer, phone);
  const sam = await page(browser, other, desktop);
  const moderator = process.env.LOCAL_KNOWLEDGE ? await page(browser, admin, desktop) : null;
  const button = (p, name) => p.getByRole('button', { name, exact: true });
  const see = (p, str) => p.getByText(str, { exact: true }).first().waitFor({ timeout: 20000 });
  const snap = async (p, name) => {
    for (const [device, size] of [
      ['desktop', desktop],
      ['mobile', phone],
      ['small', { width: 320, height: 850 }],
    ]) {
      await p.setViewportSize(size);
      await p.evaluate(() => {
        document.activeElement?.blur();
        window.scrollTo(0, 0);
      });
      await p.waitForTimeout(350);
      assert.equal(
        await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
        true,
        name + ': ' + device + ' overflow'
      );
      if (device !== 'small') {
        // Keep the fixed assistant at the bottom of the full-length capture.
        const height = await p.evaluate(() => document.documentElement.scrollHeight);
        await p.setViewportSize({ ...size, height: Math.max(height, size.height) });
        await p.waitForTimeout(250);
        await p.screenshot({
          path: path.join(output, name + '-' + device + '.png'),
          fullPage: true,
        });
      }
    }
    await p.setViewportSize(p === maya ? phone : desktop);
  };
  const first = 'Measure report load time';
  const second = 'Check exported report totals';
  const proof1 = 'Compare the same dataset before and after the change.';
  const proof2 = 'Compare exported rows and totals against a known report.';
  const evidence1 = 'On 100,000 rows the median fell from 3.2 s to 0.8 s across five runs.';
  const evidence2 = 'Exported 50 records. The row count matched.';
  const revised = 'All 50 rows matched and both totals were USD 8,240.00.';
  const invite = async (name, task, proof) => {
    await button(root, 'Invite expert').click();
    await root.getByRole('combobox', { name: /Available expert/ }).fill(name);
    await root.getByRole('option').filter({ hasText: name }).click();
    await root.getByLabel(/Their contribution/).fill(task);
    await root.getByLabel(/Proof needed/).fill(proof);
    if (task === second) await snap(root, 'invite');
    await button(root, 'Send invitation').click();
    await see(root, task);
  };
  const review = async (task, note, action) => {
    const item = root.getByRole('article', { name: task, exact: true });
    await item.getByLabel(/Review note/).fill(note);
    await button(item, action).click();
    await see(item, note);
  };
  try {
    const knowledge =
      moderator &&
      require('./knowledge.cjs')({
        moderator,
        root,
        maya,
        sam,
        owner,
        peer,
        other,
        api,
        call,
        snap,
        button,
        see,
        space,
        product,
        url,
        milestone,
      });
    if (knowledge) await knowledge.introduce();
    await root.goto(url);
    await invite('Maya Lawson', first, proof1);
    await invite('Sam Rivera', second, proof2);
    await see(root, '0 of 2 verified · Includes pending invitations');
    await maya.goto(expertUrl);
    await sam.goto(expertUrl);
    await see(maya, first);
    await see(sam, second);
    await snap(maya, 'accept');
    await button(maya, 'Accept contribution').click();
    await button(sam, 'Accept contribution').click();
    await see(maya.getByRole('article', { name: first }), 'In progress');
    await see(sam.getByRole('article', { name: second }), 'In progress');
    const refresh = async p => button(p, 'Refresh contributions').click();
    const shared = p => p.getByRole('region', { name: 'Shared handoff' });
    const send = async (p, text, action) => {
      await shared(p).getByLabel('Shared note').fill(text);
      await button(shared(p), action).click();
      await see(shared(p), text);
    };
    await root.reload();
    await button(root, 'Set up handoff').click();
    for (const [label, person] of [
      ['Handoff lead', 'Maya Lawson'],
      ['Peer reviewer', 'Sam Rivera'],
    ]) {
      await root.getByRole('combobox', { name: new RegExp(label) }).click();
      await root.getByRole('option', { name: person }).click();
    }
    const goal = 'Confirm that faster reports still export the same totals.';
    await root.getByLabel(/Shared goal/).fill(goal);
    await snap(root, 'pair');
    await button(root, 'Propose handoff').click();
    await see(root, goal);
    await refresh(maya);
    await button(maya, 'Join handoff').click();
    await shared(maya)
      .getByText(/1 of 2 agreed/)
      .waitFor();
    assert(!(await shared(maya).innerText()).includes('Sam Rivera'));
    await refresh(sam);
    await button(sam, 'Join handoff').click();
    await see(sam, 'With lead');
    await refresh(maya);
    await send(
      maya,
      'Please check the export against the baseline, using the same sample.',
      'Pass to reviewer'
    );
    await refresh(sam);
    await see(sam, 'With reviewer');
    await snap(sam, 'handoff');
    await send(
      sam,
      'The sample matches. I will attach the row count privately.',
      'Complete peer review'
    );
    await sam.getByLabel(/Your evidence/).fill(evidence2);
    await button(sam, 'Submit evidence').click();
    await see(sam, 'Waiting for owner review');
    await maya.reload();
    await see(maya, 'Shared milestone · 0 of 2 contributions verified');
    await maya.getByLabel(/Your evidence/).fill(evidence1);
    await snap(maya, 'contribute');
    await button(maya, 'Submit evidence').click();
    await see(maya, 'Waiting for owner review');
    const result = 'Faster report loads with the export row count preserved.';
    await snap(maya, 'combine');
    await send(maya, result, 'Submit joint delivery');
    const visible = await api(peer, mine);
    assert.equal(visible.length, 1);
    for (const text of [
      second,
      evidence2,
      proof2,
      space.id,
      product,
      other.user.email,
      owner.user.email,
      'Owner-only release notes',
    ]) {
      assert(!JSON.stringify(visible).includes(text), 'Private information returned to expert');
    }
    for (const actor of [peer, other]) {
      for (const route of [board, '/workspaces/' + space.id]) {
        const r = await call(actor, route);
        assert([403, 404].includes(r.status), 'Expected denial for ' + route + ', got ' + r.status);
      }
    }
    const wrong = await call(other, '/talent/contributions/' + visible[0].id, {
      action: 'VERIFY',
      revision: 3,
      note: 'Not mine',
    });
    assert.equal(wrong.status, 403);
    await root.reload();
    await see(root, evidence1);
    await see(root, evidence2);
    await see(root, result);
    assert.equal(await button(root, 'Verify contribution').count(), 0);
    await snap(root, 'accept-joint');
    await button(root, 'Accept joint delivery').click();
    await root.locator('summary').filter({ hasText: 'Past handoffs' }).waitFor();
    await maya.reload();
    await see(maya, 'Waiting for owner review');
    assert.equal(await shared(maya).count(), 0);
    await snap(root, 'review');
    await root.setViewportSize(phone);
    await review(
      first,
      'I repeated the timing check and confirmed the improvement.',
      'Verify contribution'
    );
    await root.setViewportSize(desktop);
    await review(second, 'Please include the total for both files.', 'Request changes');
    await see(root, '1 of 2 verified');
    await snap(root, 'progress');
    await sam.reload();
    await see(sam, 'Please include the total for both files.');
    await sam.getByLabel(/Your evidence/).fill(revised);
    await snap(sam, 'revise');
    await button(sam, 'Resubmit evidence').click();
    await see(sam, 'Waiting for owner review');
    await button(root, 'Refresh contributions').click();
    await see(root, revised);
    await root.setViewportSize(phone);
    await review(second, 'I checked both totals and the 50 rows.', 'Verify contribution');
    await root.reload();
    await see(root, 'All contributions verified. Milestone acceptance is separate.');
    await see(root, evidence1);
    await see(root, revised);
    await snap(root, 'verified');
    await maya.reload();
    await maya.locator('summary').filter({ hasText: 'Verified contributions' }).click();
    await see(maya, 'Shared milestone · 2 of 2 contributions verified');
    await snap(maya, 'credit');
    if (knowledge) await knowledge.publish();
    const saved = await api(owner, board);
    assert.equal(saved.items.filter(c => c.state === 'VERIFIED').length, 2);
    assert.equal(saved.open, true);
    assert.equal(
      (await api(owner, '/workspaces/' + space.id + '/milestones')).find(m => m.id === milestone.id)
        .status,
      'IN_PROGRESS'
    );
    assert.deepEqual(errors, []);
    console.log(
      'PASS two scoped contributors, private handoff, joint delivery, independent verification, revision, isolation and reload'
    );
  } catch (e) {
    for (const [i, p] of [root, maya, sam].entries()) {
      console.log('Local preview', i, (await p.locator('body').innerText()).slice(-950));
      await p.screenshot({ path: path.join(output, 'diagnostic' + i + '.png') });
    }
    throw e;
  } finally {
    await root.close();
    await maya.close();
    await sam.close();
    if (moderator) await moderator.close();
  }
};
