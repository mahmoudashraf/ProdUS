const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
module.exports = async function run({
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
  const dir = process.env.TALENT_OUTPUT || path.resolve('../tmp/talent');
  fs.mkdirSync(dir, { recursive: true });
  const product = process.env.TALENT_PRODUCT;
  const open = async (actor, view) => {
    const p = await page(browser, actor, desktop);
    await p.route('https://example.org/maya.png', route =>
      route.fulfill({ path: path.resolve('public/assets/images/users/avatar-2.png') })
    );
    await p.goto('/experts?view=' + view + '&product=' + product);
    return p;
  };
  const text = (p, name) => p.getByText(name, { exact: true }).first();
  const button = (p, name) => p.getByRole('button', { name, exact: true });
  const field = (p, label) => p.getByLabel(label, { exact: false }).first();
  const fill = (p, label, value) => field(p, label).fill(value);
  const select = async p => {
    await p.getByRole('combobox', { name: /Services/ }).fill('Query optimization');
    await p.getByRole('option', { name: 'Query optimization', exact: true }).click();
  };
  const snap = async (p, name) => {
    for (const [label, size] of [
      ['desktop', desktop],
      ['mobile', phone],
      ['small', { width: 320, height: 812 }],
    ]) {
      await p.setViewportSize(size);
      await p.evaluate(() => {
        document.activeElement?.blur();
        scrollTo(0, 0);
      });
      await p.waitForTimeout(350);
      const overflow = await p.evaluate(() => {
        if (document.documentElement.scrollWidth <= innerWidth) return [];
        return Array.from(document.querySelectorAll('body *'))
          .filter(element => element.getBoundingClientRect().right > innerWidth + 1)
          .slice(-8)
          .map(el => [
            el.tagName,
            el.className.toString().slice(0, 48),
            getComputedStyle(el).whiteSpace,
          ]);
      });
      assert.deepEqual(
        overflow,
        [],
        name + ' overflow ' + size.width + ' ' + JSON.stringify(overflow)
      );
      assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      if (label !== 'small') {
        await p.setViewportSize({
          ...size,
          height: Math.max(
            size.height,
            await p.evaluate(() => document.documentElement.scrollHeight)
          ),
        });
        await p.waitForTimeout(150);
        await p.screenshot({ path: path.join(dir, name + '-' + label + '.png'), fullPage: true });
      }
    }
    await p.setViewportSize(phone);
  };
  let p;
  try {
    if (process.env.LOCAL_COVERAGE)
      return await require('./team-coverage.cjs')({
        api, owner, peer, other, admin, product, text, button, fill, snap, errors,
        open: async (actor, view) => {
          if (p && !p.isClosed()) await p.close();
          p = await open(actor, view);
          return p;
        },
      });
    p = await open(peer, 'apply');
    await button(p, 'Create expert profile').click();
    await fill(p, 'Display name', 'Maya Lawson');
    await fill(p, 'Headline', 'Database performance engineer');
    await fill(p, 'Profile photo URL', 'https://example.org/maya.png');
    await button(p, 'Continue').click();
    await select(p);
    await fill(p, 'Skills', 'PostgreSQL, Spring, query planning');
    await fill(
      p,
      'Relevant delivery',
      'Reduced report loading time by replacing a full table read with an indexed query.'
    );
    await fill(p, 'Portfolio', 'https://example.org/work');
    await button(p, 'Continue').click();
    await fill(p, 'Starting price', '750');
    await p.getByRole('checkbox', { name: /Show my profile/ }).check();
    await snap(p, 'provider');
    await button(p, 'Submit for review').click();
    await text(p, 'Under review').waitFor();
    await snap(p, 'profile-pending');
    await p.getByRole('link', { name: 'Teams', exact: true }).first().click();
    await text(p, 'No team memberships yet').waitFor();
    assert.equal(await p.getByRole('link', { name: 'Start a team' }).count(), 0);
    assert.equal((await api(owner, '/expert-profiles')).length, 0);
    await p.close();
    p = await open(admin, 'vetting');
    await fill(p, 'Decision note', 'Portfolio and database experience reviewed.');
    await button(p, 'Verify').click();
    await button(p, 'Add to pool').waitFor();
    assert.equal((await api(owner, '/expert-profiles')).length, 0);
    await snap(p, 'admin');
    await button(p, 'Add to pool').click();
    await text(p, 'Launch pool').waitFor();
    await p.close();
    p = await open(owner, 'knowledge');
    await text(p, 'Evidence to bring back').waitFor();
    await snap(p, 'checks');
    await p.getByRole('combobox', { name: 'Choose a check' }).click();
    await p.getByRole('option', { name: 'Make a slow screen faster' }).click();
    await text(
      p,
      'The slowest part of a key flow meets an agreed response time without changing the results.'
    ).waitFor();
    await p.getByRole('link', { name: 'Use in brief' }).click();
    await text(p, 'Release check: Make a slow screen faster').waitFor();
    assert.match(await field(p, 'Desired outcome').inputValue(), /slowest part/);
    assert.match(await field(p, 'How to verify').inputValue(), /dataset size/);
    await fill(p, 'Desired outcome', 'Compare performance with the previous release.');
    await p.goto('/experts?view=find&check=not-a-check');
    assert.equal(await field(p, 'Desired outcome').inputValue(), '');
    assert.equal(await field(p, 'How to verify').inputValue(), '');
    await p.close();
    p = await open(owner, 'find');
    await select(p);
    await fill(p, 'Desired outcome', 'Reduce report loading time for large teams.');
    await fill(
      p,
      'How to verify',
      'Confirm that the first page reads 20 rows and returns the newest reports first.'
    );
    await fill(p, 'Budget limit', '1000');
    await snap(p, 'brief');
    await button(p, 'Find a match').click();
    await text(p, 'Best fit').waitFor();
    await snap(p, 'match');
    await button(p, 'Choose Maya Lawson').click();
    await button(p, 'Send brief').click();
    await text(p, 'Track request').waitFor();
    await p.close();
    for (const [key, label] of [
      ['workspace', 'Your work'],
      ['opportunities', 'Awaiting your quote'],
      ['rates', 'Edit rates and dates'],
    ]) {
      p = await open(peer, key);
      await text(p, label).waitFor();
      await snap(p, key);
      await p.close();
    }
    p = await open(peer, 'requests');
    await fill(
      p,
      'Scope and deliverables',
      'Optimize the reports query and provide before and after query plans.'
    );
    await fill(p, 'Total (USD)', '900');
    await snap(p, 'quote');
    await button(p, 'Offer to deliver').click();
    await text(p, 'Quote ready').waitFor();
    await p.close();
    p = await open(owner, 'requests');
    await p.getByRole('combobox', { name: 'Workspace' }).click();
    await p.getByRole('option', { name: 'Create a workspace' }).click();
    await fill(p, 'Workspace name', 'Pilot readiness');
    await snap(p, 'agreement');
    await button(p, 'Agree and assign').click();
    await text(p, 'In delivery').waitFor();
    await p.close();
    p = await open(peer, 'requests');
    await fill(
      p,
      'Evidence of delivery',
      'The updated query reads 20 rows. Checked the newest reports against a 100,000-row test set.'
    );
    await snap(p, 'deliver');
    await button(p, 'Submit evidence').click();
    await text(p, 'Evidence ready').waitFor();
    await p.close();
    p = await open(owner, 'requests');
    await fill(
      p,
      'What did you check',
      'Compared the result order and confirmed the execution plan reads 20 rows.'
    );
    await snap(p, 'verify');
    await button(p, 'Accept delivery').click();
    await text(p, 'Delivery accepted').waitFor();
    await p.reload();
    await text(p, 'Delivery accepted').waitFor();
    await text(p, 'Accepted by owner').waitFor();
    await snap(p, 'history');
    await p.close();
    p = await open(peer, 'reputation');
    await text(p, '1 accepted').waitFor();
    await snap(p, 'reputation');
    await p.close();
    p = await open(peer, 'apply');
    await text(p, 'What I bring').waitFor();
    await snap(p, 'profile');
    await button(p, 'Apply as a team').click();
    await fill(p, 'Team name', 'Fieldwork Studio');
    await fill(p, 'Headline', 'Data engineering and platform delivery');
    await button(p, 'Continue').click();
    await select(p);
    await fill(p, 'Skills', 'PostgreSQL, data pipelines, Spring');
    await fill(
      p,
      'Relevant delivery',
      'Built a reporting platform with nightly imports and live product metrics.'
    );
    await fill(p, 'Portfolio', 'https://example.org/studio');
    await snap(p, 'team-apply');
    await button(p, 'Continue').click();
    await fill(p, 'Starting price', '950');
    await p.getByRole('checkbox', { name: /Show my profile/ }).check();
    await button(p, 'Submit for review').click();
    await text(p, 'Under review').waitFor();
    await p.close();
    p = await open(admin, 'vetting');
    await fill(p, 'Name, lead or skill', 'Fieldwork');
    await fill(p, 'Decision note', 'Verified delivery lead and reviewed team portfolio.');
    await button(p, 'Verify').click();
    await button(p, 'Add to pool').click();
    await button(p, 'Remove from pool').waitFor();
    await p.close();
    p = await open(owner, 'find');
    await select(p);
    await fill(p, 'Desired outcome', 'Speed up reports for our largest customers.');
    await fill(p, 'How to verify', 'Compare the query plan on the same data before and after.');
    await fill(p, 'Budget limit', '250');
    await button(p, 'Find a match').click();
    await text(p, 'No available match for this brief').waitFor();
    await text(p, 'Continue with my team').waitFor();
    assert.equal(await text(p, 'Maya Lawson').count(), 0);
    await snap(p, 'unavailable');
    await button(p, 'Edit brief').click();
    await fill(p, 'Budget limit', '1200');
    await button(p, 'Find a match').click();
    await button(p, 'Choose Maya Lawson').waitFor();
    await text(p, 'Compare 1 alternative').click();
    await button(p, 'View Fieldwork Studio').waitFor();
    await snap(p, 'compare');
    await button(p, 'View Fieldwork Studio').click();
    await button(p, 'Choose Fieldwork Studio').waitFor();
    await snap(p, 'team-match');
    await text(p, 'Invite interest instead').click();
    await p.getByRole('combobox', { name: /Release check/ }).click();
    await p.getByRole('option', { name: 'Make a slow screen faster' }).click();
    await p.getByRole('combobox', { name: /Open to/ }).click();
    await p.getByRole('option', { name: 'Teams only' }).click();
    await snap(p, 'preview-check');
    await button(p, 'Publish release check').click();
    await text(p, 'Interested providers (0)').waitFor({ timeout: 15000 });
    await p.close();
    p = await open(peer, 'workspace');
    await p.getByRole('link', { name: /Open release checks/ }).click();
    await text(p, 'All requested services offered').waitFor({ timeout: 15000 });
    const published = await api(peer, '/talent/opportunities');
    assert.equal(published.length, 1);
    assert.equal(published[0].listings.length, 1);
    assert.equal(published[0].listings[0].team, true);
    for (const privateValue of [
      product,
      owner.user.email,
      'our largest customers',
      'Compare the query plan',
    ]) {
      assert(!JSON.stringify(published).includes(privateValue));
    }
    await snap(p, 'open-check');
    await button(p, "I'm interested").click();
    await text(p, 'Interest sent').waitFor();
    await p.reload();
    await button(p, 'Withdraw interest').waitFor();
    await p.close();
    p = await open(owner, 'notices');
    await text(p, 'Interested providers (1)').waitFor({ timeout: 15000 });
    await snap(p, 'team-reply');
    await button(p, 'Send brief to Fieldwork Studio').click();
    await text(p, 'Awaiting quote').waitFor();
    await snap(p, 'private-brief');
    await p.close();
    p = await open(peer, 'opportunities');
    await text(p, 'Speed up reports for our largest customers.').waitFor();
    await p.getByRole('link', { name: /Open release checks/ }).click();
    await text(p, 'No matching checks right now').waitFor();
    await p.close();
    p = await open(peer, 'knowledge');
    await p.getByRole('link', { name: 'Invite a teammate' }).click();
    await text(p, 'Invite a teammate').waitFor();
    assert.match(await field(p, 'Invitation note').inputValue(), /first-time user/);
    await fill(p, 'Teammate email', owner.user.email);
    await fill(p, 'Invitation note', 'Help us review database changes for our reporting projects.');
    await button(p, 'Send invitation').click();
    await button(p, 'Cancel invitation').waitFor();
    await snap(p, 'team');
    await p.close();
    p = await open(owner, 'teams');
    await button(p, 'Accept invitation').waitFor();
    await snap(p, 'invitation');
    await button(p, 'Accept invitation').click();
    await text(p, 'Your membership').waitFor();
    await text(p, 'Maya Lawson').first().waitFor();
    assert(!(await p.locator('body').innerText()).includes(peer.user.email));
    await snap(p, 'member');
    await p.close();
    p = await open(peer, 'teams');
    await text(p, 'Team member').first().waitFor();
    await snap(p, 'together');
    assert.deepEqual(errors, []);
    console.log(
      'PASS expert enrollment fixture, application, vetting, curation, match, agreement, delivery, history and team membership'
    );
  } catch (error) {
    if (p && !p.isClosed())
      await p.screenshot({ path: path.join(dir, 'diagnostic.png'), fullPage: true });
    console.log(
      'Browser failure',
      error.message,
      p && !p.isClosed() ? (await p.locator('body').innerText()).slice(-1000) : ''
    );
    throw error;
  } finally {
    await p?.close();
  }
};
