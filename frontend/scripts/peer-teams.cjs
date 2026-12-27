// Real test API with separate local identities, no hosted sign-in or remote services.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
module.exports = async ({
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
}) => {
  const output = process.env.TALENT_OUTPUT || path.resolve('../tmp/peer-proof');
  fs.mkdirSync(output, { recursive: true });
  const apiRoot = 'http://127.0.0.1:' + Number(process.argv[2]) + '/api/talent/';
  const call = async (actor, url, data) =>
    fetch(apiRoot + url, {
      method: data ? 'POST' : 'GET',
      headers: { authorization: 'Bearer ' + actor.token, 'content-type': 'application/json' },
      body: data ? JSON.stringify(data) : undefined,
      redirect: 'error',
    });
  for (const [actor, name, headline, skills] of [
    [peer, 'Maya Lawson', 'Database performance engineer', 'PostgreSQL, query plans'],
    [other, 'Sam Rivera', 'Quality engineer', 'Regression testing, reporting'],
  ]) {
    const me = await api(actor, '/talent/me');
    const { id } = await api(actor, '/talent/applications', {
      team: false,
      name,
      headline,
      skills,
      portfolio: 'https://example.org/work',
      experience: 'Private work history',
      capacity: 2,
      starts: new Date().toISOString().slice(0, 10),
      until: new Date(Date.now() + 86400000 * 45).toISOString().slice(0, 10),
      currency: 'USD',
      services: [me.services[0].id],
      optedIn: false,
      revision: 0,
      submit: true,
    });
    assert.equal(
      (
        await call(admin, 'admin/' + id, {
          action: 'VERIFY',
          revision: 1,
          note: 'Reviewed test profile',
        })
      ).status,
      200
    );
  }
  const lead = await page(browser, peer, desktop);
  const expert = await page(browser, other, phone);
  const see = (p, str) => p.getByText(str, { exact: true }).first().waitFor({ timeout: 22000 });
  const click = (p, name) => p.getByRole('button', { name, exact: true }).click();
  const link = (p, name) => p.getByRole('link', { name, exact: true }).first().click();
  const field = (p, name, text) => p.getByLabel(name).first().fill(text);
  const snap = async (p, name) => {
    for (const [label, size] of [
      ['desktop', desktop],
      ['mobile', phone],
      ['small', { width: 320, height: 844 }],
    ]) {
      await p.setViewportSize(size);
      await p.evaluate(() => {
        document.activeElement?.blur();
        window.scrollTo(0, 0);
      });
      await p.waitForTimeout(320);
      assert(
        await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
        name + ' overflow ' + label
      );
      if (label !== 'small') {
        const height = await p.evaluate(() => document.documentElement.scrollHeight);
        await p.setViewportSize({ ...size, height: Math.max(height, size.height) });
        await p.waitForTimeout(160);
        await p.screenshot({
          path: path.join(output, name + '-' + label + '.png'),
          fullPage: true,
        });
      }
    }
    await p.setViewportSize(p === lead ? desktop : phone);
  };
  const teams = '/experts?view=teams';
  const board = teams + '&tab=roles';
  const title = 'Reports quality engineer';
  const details = 'Walk through the export flow with sample data and check totals before release.';
  const note = 'I compare the rows in a reference dataset with the exported report.';
  const question = 'Can we pair on Tuesday at 10 UTC?';
  const response = 'Yes. I can bring a sample report and the test checklist.';
  try {
    for (const p of [lead, expert]) {
      await p.goto('/experts?view=apply');
      await click(p, 'Join team space');
      await see(p, 'Let team leads invite me');
    }
    await expert.locator('summary').filter({ hasText: 'Preview for teammates' }).click();
    await expert.getByText('Allow milestone invites from teammates', { exact: true }).click();
    await expert.getByText(/Teammates can invite you when you have room/).waitFor();
    await expert.reload();
    await expert.getByText(/Teammates can invite you when you have room/).waitFor();
    await expert.locator('summary').filter({ hasText: 'Preview for teammates' }).click();
    await expert.getByLabel('Allow milestone invites from teammates').evaluate(el => {
      if (!el.checked) throw Error('Missing teammate invitation consent');
    });
    await snap(expert, 'peer-preview');
    await lead.goto(teams);
    await link(lead, 'Start a team');
    await field(lead, 'Team name', 'Fieldwork Studio');
    await field(lead, 'What will you work on', 'Faster reporting and trustworthy exports');
    await click(lead, 'Create private team');
    await see(lead, 'Team members');
    await link(lead, 'Open a role');
    await field(lead, 'Role title', title);
    await field(lead, 'What will this person', details);
    await field(lead, 'Required skills', 'Regression testing, reporting');
    await field(lead, 'Useful skills', 'Accessibility');
    await field(lead, 'Working hours', '2 hours each Tuesday, 10:00 UTC');
    await field(lead, 'What would show', 'How do you check that a report is complete?');
    await snap(lead, 'open-role');
    await click(lead, 'Publish role');
    await see(lead, title);
    await see(lead, 'No more available teammates.');
    assert.equal((await call(owner, 'peers/roles')).status, 403);
    const projection = await api(other, '/talent/peers/roles');
    assert.equal(projection.length, 1);
    for (const privateText of [
      peer.user.email,
      other.user.email,
      'Private work history',
      'Faster reporting and trustworthy exports',
      'example.org/work',
    ])
      assert(!JSON.stringify(projection).includes(privateText));
    await expert.goto(board);
    await see(expert, title);
    await snap(expert, 'discover');
    await expert.getByRole('link').filter({ hasText: title }).click();
    await field(expert, 'How would you help', note);
    await snap(expert, 'apply-role');
    await click(expert, 'Apply to join');
    await see(expert, 'Awaiting reply');
    await lead.reload();
    await see(lead, note);
    await field(lead, 'Private reply', question);
    await click(lead, 'Send reply');
    await see(lead, question);
    await click(expert, 'Refresh conversation');
    await see(expert, question);
    await field(expert, 'Private reply', response);
    await click(expert, 'Send reply');
    await see(expert, response);
    await lead.reload();
    await see(lead, response);
    await snap(lead, 'role-chat');
    await lead.locator('summary').filter({ hasText: 'Try a practice exercise together' }).click();
    await click(lead, 'Offer practice');
    await see(lead, 'Practice offered');
    await click(expert, 'Refresh conversation');
    await click(expert, 'Start practice');
    await expert
      .getByText(/Practice ·/)
      .first()
      .waitFor();
    await snap(expert, 'practice');
    const sample =
      'The paid-only total matches. I would also test a refund-only export and check its label.';
    await field(expert, 'Private reply', sample);
    await click(expert, 'Send reply');
    await see(expert, sample);
    await click(lead, 'Refresh conversation');
    await see(lead, sample);
    await click(lead, 'Finish practice');
    await see(lead, 'Practice finished · No change to membership');
    await lead.setViewportSize(phone);
    const menu = lead.getByRole('button', { name: 'Toggle navigation' });
    await lead
      .locator('button[aria-label="Toggle navigation"][aria-expanded="false"]')
      .waitFor({ state: 'visible', timeout: 5000 });
    await lead.locator('.MuiDrawer-modal').waitFor({ state: 'detached', timeout: 5000 });
    await menu.focus();
    await menu.press('Enter');
    await lead
      .locator('.MuiDrawer-modal .MuiDrawer-paper')
      .waitFor({ state: 'visible', timeout: 5000 });
    await lead.keyboard.press('Escape');
    await lead.locator('.MuiDrawer-modal').waitFor({ state: 'detached', timeout: 5000 });
    assert(
      await menu.evaluate(el => document.activeElement === el),
      'Focus did not return to navigation'
    );
    await click(lead, 'Accept applicant');
    await see(lead, 'Filled');
    await link(lead, 'View team');
    await see(lead, 'Sam Rivera');
    await see(lead, 'Reports quality engineer · Roster only');
    await snap(lead, 'role-roster');
    await expert.reload();
    await see(expert, 'Welcome to Fieldwork Studio');
    await snap(expert, 'welcome');
    await link(expert, 'Meet your team');
    await see(expert, 'Maya Lawson');
    await see(expert, 'Your membership');
    await snap(expert, 'role-member');
    const roster = await api(other, '/teams/' + projection[0].opening.team + '/members');
    assert.equal(roster.length, 2);
    assert(roster.every(m => !m.user.email));
    assert.equal(roster.filter(m => m.rosterOnly).length, 1);
    assert.equal(roster.find(m => m.rosterOnly).responsibility, title);
    await link(lead, 'Apply for a team listing');
    await see(lead, 'Team application');
    assert.equal(await lead.getByLabel('Team name').first().inputValue(), 'Fieldwork Studio');
    assert.equal((await api(owner, '/teams')).length, 0);
    assert.equal((await api(owner, '/expert-profiles')).length, 0);
    assert.equal((await api(other, '/talent/peers/roles')).length, 0);
    assert.equal((await api(peer, '/talent/me')).teams.length, 1);
    assert.deepEqual(errors, []);
    console.log(
      'PASS team-only expert, voluntary role, private exchange, single roster, no solo listing'
    );
  } catch (e) {
    for (const [name, p] of [
      ['lead', lead],
      ['expert', expert],
    ]) {
      console.log(name, (await p.locator('body').innerText()).slice(-950));
      await p.screenshot({ path: path.join(output, name + '-failure.png'), fullPage: true });
    }
    throw e;
  } finally {
    await lead.close();
    await expert.close();
  }
};
