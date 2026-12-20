'use strict';

const fs = require('node:fs');
const { check, same, tasks, uuid } = require('./journey-live-guard.cjs');

function session(root, product) {
  check(/^http:\/\/127\.0\.0\.1:\d+$/.test(root) && uuid.test(product));
  const token = fs.readFileSync(0, 'utf8');
  check(token.length > 0 && !/[\r\n]/.test(token));
  const api = root + '/api/journeys';
  const home = root + '/products/' + product + '/journey';
  const selected = ['fact', 'fact', 'result', 'finding'];
  const refs = ['e3', 'e3', 'e6', 'e7'];
  const allowed = [...tasks.keys()].flatMap((task, i) => [
    ['assistance', { task, confirm: true, refs: [refs[i]] }],
    ['dismiss', { version: 8 + 2 * i }],
  ]);
  allowed.push(['preference', { optedOut: true }]);
  let n = 0;
  let journal;
  let blocked = false;
  let pending;

  async function forward(route) {
    const request = route.request();
    try {
      check(!blocked && !request.redirectedFrom());
      if (request.method() === 'GET') check(request.url() === api + '?product=' + product);
      else {
        check(request.method() === 'POST' && pending && n < allowed.length);
        const body = request.postDataJSON();
        const [kind, data] = allowed[n];
        check(pending === kind && uuid.test(body.command) && body.version === 7 + n);
        check(body.kind === kind && same(body.data, data));
        check(request.url() === api + '/' + journal + (kind === 'assistance' ? '/assist' : ''));
        pending = undefined;
        n++;
      }
      await route.continue({ headers: { ...request.headers(), Authorization: 'Bearer ' + token } });
    } catch {
      blocked = true;
      await route.abort().catch(() => {});
    }
  }
  async function run(page, { click, field, choose, check: visible, capture }) {
    async function reload() {
      const reply = page.waitForResponse(r => r.url() === api + '?product=' + product);
      await page.reload();
      const record = await (await reply).json();
      check(record.product === product && uuid.test(record.id) && record.version === 7 + n);
      return record;
    }
    async function submit(label) {
      const [kind] = allowed[n];
      pending = kind;
      const opts = { timeout: kind === 'assistance' ? 135000 : 10000 };
      const [response, refreshed] = await Promise.all([
        page
          .waitForResponse(
            r => r.url().startsWith(api + '/') && r.request().method() === 'POST',
            opts
          )
          .then(r => {
            check(r.ok());
            return r;
          }),
        page.waitForResponse(r => r.url() === api + '?product=' + product, opts),
        click(page, label),
      ]);
      check(!blocked && !pending && refreshed.ok());
      const record = await refreshed.json();
      check(record.id === journal && record.product === product && record.version === 7 + n);
      const entry = record.entries.at(-1);
      check(
        entry.kind === kind &&
          entry.version === record.version &&
          entry.command === response.request().postDataJSON().command
      );
      return entry.data;
    }
    await visible(page, 'Ask LoomAI');
    const initial = await reload();
    journal = initial.id;
    check(initial.activity.length === 0 && initial.flags.assistance && !initial.flags.execution);
    for (const [task, label] of tasks) {
      const i = n / 2;
      await click(page, 'Ask LoomAI');
      await choose(page, /What would help/, label);
      await page.getByRole('checkbox', { name: new RegExp('^' + selected[i] + ' ') }).check();
      const draft = await submit('Send selected context to LoomAI');
      check(
        draft.task === task &&
          draft.status === 'draft' &&
          !!draft.run &&
          same(draft.refs, [refs[i]])
      );
      const output = draft.output;
      check(output?.why && output.suggestedOutcome);
      await visible(page, output.why);
      await visible(page, output.suggestedOutcome);
      await capture(page, 'task-' + task);
      const editor =
        task === 'journey-experiment' ? 'offer' : output.steps?.length ? 'title0' : null;
      if (editor) {
        await click(page, 'Review and edit');
        const input = field(page, editor);
        const expected = editor === 'offer' ? output.experiment.offer : output.steps[0].title;
        check((await input.isEditable()) && (await input.inputValue()) === expected);
        await page.goBack();
        await visible(page, output.why);
      } else check(!(await page.getByRole('button', { name: 'Review and edit' }).count()));
      await submit('Dismiss suggestion');
      console.log('Walkthrough: PASS ' + task);
    }
    await submit('Continue without AI');
    await visible(page, 'Allow AI help');
    const saved = await reload();
    check(saved.optedOut && saved.activity.length === 4 && !blocked && n === allowed.length);
    check(!saved.entries.some(e => e.kind === 'assistance' && e.data.output));
    await visible(page, 'Allow AI help');
    await click(page, 'Choose another step');
    await click(page, 'Add evidence');
    check(await field(page, 'text').isEditable());
    console.log('Walkthrough: PASS opt-out and manual fallback');
  }
  return { home, forward, run };
}

module.exports = { session };
