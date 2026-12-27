// Extends the three-session contribution check. All approvals through the local UI.
const assert = require('node:assert/strict');
module.exports = ({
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
}) => {
  const browse = '/experts?view=knowledge&section=';
  const click = (p, label) => button(p, label).click({ timeout: 12000 });
  const link = (p, label) =>
    p.getByRole('link', { name: label, exact: true }).first().click({ timeout: 15000 });
  const field = (p, label, text) => p.getByLabel(label).first().fill(text, { timeout: 14000 });
  const choose = async (p, label, value) => {
    await p.getByRole('combobox', { name: new RegExp(label) }).click({ timeout: 12000 });
    const items = p.getByRole('option');
    await (value ? items.filter({ hasText: value }) : items).first().click();
  };
  const moderate = async (title, all = false) => {
    await moderator.goto('/experts?view=vetting');
    const panel = moderator.locator('summary').filter({ hasText: 'Knowledge review' });
    await panel.click({ timeout: 18000 });
    await see(moderator, title);
    if (all) await snap(moderator, 'moderation');
    await click(moderator, 'Publish to ' + (all ? 'all enrolled members' : 'verified peers'));
    await panel.waitFor({ state: 'detached' });
  };
  const q = 'How can we check an export after a speed improvement?';
  const a = 'Compare identifiers before you compare totals';
  const title = 'Faster reports without missing orders';
  const copy = 'Compare the paid orders only';
  const steps = 'Keep an unchanged sample\nCompare each order ID\nReconcile the sum by currency';
  const save = async p => {
    await click(p, 'Save private draft');
    await see(p, 'Private draft');
  };
  const submit = async p => {
    await save(p);
    await click(p, 'Submit for moderation');
    await see(p, 'In moderation');
  };
  return {
    async introduce() {
      for (const actor of [peer, other]) {
        const me = await api(actor, '/talent/peers/me');
        assert.equal(
          (
            await call(actor, '/talent/peers/me', {
              ...me.preference,
              teaming: true,
              contact: true,
            })
          ).status,
          200
        );
      }
      const team = await api(peer, '/talent/peers/teams', {
        name: 'Fieldwork Studio',
        purpose: 'Release support',
      });
      const role = await api(peer, '/talent/peers/roles', {
        team,
        title: 'Export quality partner',
        outcome: 'Check the sample totals',
        required: 'Reporting',
        helpful: 'Data quality',
        overlap: 'Thursday morning',
        demonstrate: 'Show an export check',
        closes: new Date(Date.now() + 5 * 86400000).toISOString().slice(0, 10),
      });
      await maya.goto(browse + 'questions');
      await link(maya, 'New question');
      await choose(maya, 'Service channel');
      await field(maya, 'Question', q);
      await field(
        maya,
        'Context',
        'A faster reporting screen still exports the same number of rows.'
      );
      await field(maya, 'What I tried', 'The row count matches the original export.');
      await field(maya, 'Where I need help', 'What else should I compare before releasing?');
      await snap(maya, 'ask-peer');
      await submit(maya);
      assert.equal((await api(other, '/talent/knowledge')).posts.length, 0);
      await moderate(q);
      await sam.goto(browse + 'questions');
      await link(sam, q);
      await link(sam, 'Write an answer');
      await field(sam, 'Answer title', a);
      await field(sam, 'What to check', 'A duplicate order can hide a missing one.');
      await field(
        sam,
        'Suggested approach',
        'Sort the IDs. Compare each row and record any missing or duplicate values.'
      );
      await field(
        sam,
        'How to verify',
        'One duplicate in a small example should make the comparison fail.'
      );
      await field(sam, 'Reusable checklist', steps);
      await submit(sam);
      await moderate(a);
      await maya.goto(browse + 'questions');
      await link(maya, q);
      await see(maya, 'Answers (1)');
      await snap(maya, 'answers');
      await link(maya, 'View answer');
      await choose(maya, 'Your opening', 'Export quality partner');
      await field(
        maya,
        'Personal invitation',
        'Your example of a hidden duplicate is a useful release check. Shall we pair on it?'
      );
      await snap(maya, 'answer-invite');
      await click(maya, 'Invite to role');
      await see(maya, 'Invitation sent');
      await sam.goto('/experts?view=teams&tab=roles&role=' + role);
      await click(sam, 'Join team');
      await see(sam, 'Welcome to Fieldwork Studio');
      assert.equal((await api(peer, '/teams/' + team + '/members')).length, 2);
      console.log('PASS question > answer > invitation > joined');
    },
    async publish() {
      await link(root, 'Draft a team lesson');
      assert.equal(await root.getByLabel('Example title').inputValue(), '');
      await choose(root, 'Service channel');
      await choose(root, 'Share with', 'All enrolled members');
      await field(root, 'Example title', title);
      await field(
        root,
        'Problem and constraints',
        'Two exports both showed three orders. One contained a duplicate in place of a missing order.'
      );
      await field(
        root,
        'Options and chosen approach',
        'Counting rows was quick but missed the swap. We used a fixed sample and compared sorted IDs first.'
      );
      await field(
        root,
        'Evidence and limits',
        'Example: expected A, B, C; received A, B, B. The ID check caught the swap. It does not test other filters.'
      );
      await field(root, 'Reusable checklist', steps);
      await save(root);
      await snap(root, 'team-preview');
      await click(root, 'Request contributor approval');
      await see(root, 'Contributor review');
      for (const p of [maya, sam]) {
        await p.goto(browse + 'mine');
        await link(p, title);
        const body = await p.locator('body').innerText();
        assert(!body.includes('Owner-only release notes') && !body.includes('Private feedback'));
        if (p === sam) await snap(p, 'team-credit');
        await click(p, 'Approve text and credit');
        if (p === maya) await button(p, 'Approve text and credit').waitFor({ state: 'detached' });
        else await see(p, 'In moderation');
      }
      await moderate(title, true);
      await root.goto(browse + 'examples');
      await link(root, title);
      await see(root, 'Checks to reuse');
      const another = await api(owner, '/workspaces/' + space.id + '/milestones', {
        title: 'Next release',
        status: 'IN_PROGRESS',
      });
      await root.reload();
      await choose(root, 'Your milestone', 'Next release');
      await snap(root, 'shared-example');
      await click(root, 'Save to milestone');
      await see(root, 'Checklist saved privately.');
      await root.goto(url.replace(milestone.id, another.id));
      await click(root, 'Adapt steps');
      await field(root, 'Your steps', steps + '\n' + copy);
      await click(root, 'Save steps');
      await see(root, copy);
      const firstStep = root.getByRole('checkbox', { name: 'Keep an unchanged sample' });
      await firstStep.click();
      await see(root, '1/4');
      assert(await firstStep.isChecked());
      await root.reload();
      await see(root, '1/4');
      assert(await firstStep.isChecked());
      await snap(root, 'saved-checks');
      assert.equal((await call(peer, '/talent/knowledge/milestones/' + another.id)).status, 403);
      const publication = (await api(peer, '/talent/knowledge')).posts.find(
        p => p.text.title === title
      );
      for (const secret of [
        space.id,
        product,
        milestone.id,
        owner.user.email,
        other.user.email,
        'Owner-only release notes',
        copy,
        '8,240.00',
      ])
        assert(!JSON.stringify(publication).includes(secret));
      console.log(
        'PASS private lesson > exact approvals > moderation > private adapted checklist > restore'
      );
    },
  };
};
