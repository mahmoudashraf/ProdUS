// Browser drives all paid-team decisions. Only seed the existing vetted listings and invitation.
const assert = require('node:assert/strict');
module.exports = async function ({
  api,
  owner,
  peer,
  other,
  admin,
  product,
  text,
  button,
  fill,
  snap,
  errors,
  open,
}) {
  const endpoint = 'http://127.0.0.1:' + Number(process.argv[2]) + '/api';
  const date = days => new Date(Date.now() + days * 86400000).toISOString().slice(0, 10);
  const me = await api(peer, '/talent/me');
  const services = ['Query optimization', 'Regression testing'].map(label =>
    me.services.find(s => s.name === label)
  );
  assert(services.every(Boolean));
  const approve = async (actor, name, team, serviceIds) => {
    const listing = await api(actor, '/talent/applications', {
      name,
      team,
      services: serviceIds,
      headline: team ? 'Reporting, performance and quality' : 'Reporting and product quality',
      skills: team ? 'PostgreSQL, Spring, Testing' : 'PostgreSQL, Testing',
      portfolio: 'https://example.org/portfolio',
      experience: 'Compared timing and totals on large data exports.',
      capacity: 1,
      starts: date(-1),
      until: date(45),
      currency: 'USD',
      fee: team ? 80000 : 40000,
      optedIn: actor !== other,
      revision: 0,
      submit: true,
    });
    for (const [action, revision] of [
      ['VERIFY', 1],
      ['ADD', 2],
    ]) {
      const response = await fetch(endpoint + '/talent/admin/' + listing.id, {
        method: 'POST',
        redirect: 'error',
        headers: { Authorization: 'Bearer ' + admin.token, 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, revision, note: 'Local qualification' }),
      });
      assert.equal(response.status, 200);
    }
    return listing.id;
  };
  await approve(peer, 'Maya Lawson', false, [services[0].id]);
  await approve(other, 'Sam Rivera', false, [services[1].id]);
  const team = await approve(
    peer,
    'Fieldwork Studio',
    true,
    services.map(s => s.id)
  );
  await api(peer, '/teams/' + team + '/invitations', {
    email: other.user.email,
    role: 'QUALITY_REVIEWER',
    message: 'Review reporting changes together',
  });
  let p = await open(other, 'teams');
  await button(p, 'Accept invitation').click();
  await text(p, 'Paid team roles').waitFor();
  p = await open(peer, 'teams');
  await text(p, 'Needs coverage').waitFor();
  await snap(p, 'cover-gap');
  p = await open(other, 'teams');
  const outcome = 'Load customer reports in under two seconds.';
  const proof = 'Return the same totals and measure response time on 100,000 rows.';
  const need = {
    product,
    services: services.map(s => s.id),
    outcome,
    proof,
    due: date(21),
    currency: 'USD',
    budget: 120000,
  };
  assert.deepEqual(await api(owner, '/talent/match', need), []);
  await button(p, 'Offer my services with this team').click();
  await text(p, 'Open to team offers').waitFor();
  await snap(p, 'cover-optin');
  p = await open(owner, 'find');
  for (const s of services) {
    await p.getByRole('combobox', { name: /Services/ }).fill(s.name);
    await p.getByRole('option', { name: s.name, exact: true }).click();
  }
  await fill(p, 'Desired outcome', outcome);
  await fill(p, 'How to verify', proof);
  await fill(p, 'Budget limit', '1200');
  await button(p, 'Find a match').click();
  await text(p, 'Who could cover the work').waitFor();
  assert((await p.locator('body').innerText()).includes('Sam Rivera'));
  await snap(p, 'cover-map');
  await button(p, 'Choose Fieldwork Studio').click();
  await button(p, 'Send brief').click();
  await text(p, 'Track request').waitFor();
  p = await open(peer, 'requests');
  await p.getByRole('combobox', { name: 'Regression testing' }).click();
  await p.getByRole('option', { name: 'Sam Rivera' }).click();
  await fill(
    p,
    'Role, proof and pay terms',
    'Compare export totals before and after the change. Send row counts. USD 350 agreed with Fieldwork.'
  );
  await fill(
    p,
    'Scope and deliverables',
    'Tune the reports query and compare results against a sample export.'
  );
  await fill(p, 'Total (USD)', '1050');
  await snap(p, 'cover-brief');
  await button(p, 'Request team agreement').click();
  await text(p, 'Confirming team').waitFor();
  const [pending] = await api(owner, '/talent/requests');
  assert(!pending.total && !pending.roles.length && !pending.scope);
  assert.deepEqual(await api(other, '/talent/requests'), []);
  const details = JSON.stringify(await api(other, '/talent/coverage/mine'));
  for (const value of [
    product,
    owner.user.email,
    outcome,
    proof,
    'Tune the reports query',
    '105000',
  ])
    assert(!details.includes(value));
  p = await open(other, 'workspace');
  await button(p, 'Agree to my role').waitFor();
  await snap(p, 'cover-consent');
  await button(p, 'Agree to my role').click();
  await button(p, 'Withdraw agreement').waitFor();
  p = await open(owner, 'requests');
  await text(p, 'Quote ready').waitFor();
  await text(p, 'Maya Lawson · Team lead').waitFor();
  await p.getByRole('combobox', { name: 'Workspace' }).click();
  await p.getByRole('option', { name: 'Create a workspace' }).click();
  await fill(p, 'Workspace name', 'Report release');
  await snap(p, 'cover-agreement');
  await button(p, 'Agree and assign').click();
  await text(p, 'In delivery').waitFor();
  assert.equal((await api(other, '/talent/me')).applications[0].remaining, 0);
  p = await open(peer, 'requests');
  await fill(p, 'Evidence of delivery', 'Ready');
  assert(await button(p, 'Submit evidence').isDisabled());
  p = await open(other, 'workspace');
  await fill(
    p,
    'My evidence',
    'Both samples returned 100,000 rows. The totals matched on all 12 periods.'
  );
  await snap(p, 'cover-proof');
  await button(p, 'Submit my proof').click();
  await text(p, 'Proof submitted').waitFor();
  p = await open(peer, 'requests');
  await text(p, 'Contributor proof').waitFor();
  await fill(
    p,
    'Evidence of delivery',
    'Median report time fell from 3.4 s to 1.2 s on the same export. Counts and totals match.'
  );
  await snap(p, 'cover-deliver');
  await button(p, 'Submit evidence').click();
  await text(p, 'Evidence ready').waitFor();
  p = await open(owner, 'requests');
  await fill(p, 'What did you check', 'Reproduced the timings and checked the export totals.');
  await snap(p, 'cover-review');
  await button(p, 'Accept delivery').click();
  await text(p, 'Delivery accepted').waitFor();
  await p.reload();
  await text(p, 'Contributor proof').waitFor();
  await text(p, 'Delivery accepted').waitFor();
  await snap(p, 'cover-accepted');
  assert.equal((await api(other, '/talent/me')).applications[0].remaining, 1);
  assert.deepEqual(errors, []);
  console.log(
    'PASS named team coverage, opt-in, owner quote, independent proof and assignment history'
  );
};
