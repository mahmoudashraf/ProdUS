// Offline replay of a synthetic report from stagingNativeOwnerJourney. No live requests or sign-in.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { build } = require('esbuild');
const { chromium } = require('playwright');

const { final: report, reopened } = JSON.parse(fs.readFileSync(0, 'utf8'));
const { productId, source, ref, reviewAreas, codexSnapshot, sourceUpdates } = report;
assert.deepEqual(report, reopened);
assert.equal(source.repository, 'team/orders');
assert.equal(report.outcome, 'completed');
assert.deepEqual(
  sourceUpdates.map(row => row.topic),
  ['OVERVIEW', ...reviewAreas]
);

const shell = `
import { createRoot } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { CssBaseline } from '@mui/material';
import Reviews from './src/features/platform/review/OwnerEvidenceReview';
createRoot(document.getElementById('root')).render(
  <QueryClientProvider client={new QueryClient()}>
    <CssBaseline/><main style={{padding:16}}>
      <Reviews enabled loading={false} productId={location.pathname.slice(1)}/>
    </main>
  </QueryClientProvider>
);`;
const bridge = `
import { createContext } from 'react';
export const SupabaseAuthContext = createContext(null);
export default 'a';
export async function getJson(path, body) {
  const response = await fetch(path, body ? {method:'POST',body:JSON.stringify(body)} : {});
  if (!response.ok) throw new Error('unexpected request');
  return response.json();
}
export const postJson = getJson;
export const deleteJson = () => {throw Error('no writes')};
`;
async function run() {
  const bundle = await build({
    bundle: true,
    write: false,
    jsx: 'automatic',
    stdin: { contents: shell, loader: 'jsx', resolveDir: process.cwd() },
    define: { 'process.env.NODE_ENV': '"production"' },
    plugins: [
      {
        name: 'offline-report',
        setup(b) {
          b.onResolve(
            { filter: /^(\.\.\/api|@\/contexts\/SupabaseAuthContext|next\/link)$/ },
            a => ({ path: a.path, namespace: 'fixture' })
          );
          b.onLoad({ filter: /.*/, namespace: 'fixture' }, () => ({
            contents: bridge,
            resolveDir: process.cwd(),
          }));
        },
      },
    ],
  });
  const browser = await chromium.launch({
    executablePath: process.env.JOURNEY_CHROMIUM || undefined,
  });
  try {
    for (const width of [1440, 390]) {
      const page = await browser.newPage({
        viewport: { width, height: 860 },
        serviceWorkers: 'block',
      });
      page.setDefaultTimeout(7500);
      const errors = [];
      page.on('pageerror', e => errors.push(e.message));
      const requests = [];
      let reads = 0;
      const path = '/scanner/reviews';
      const origin = 'http://127.0.0.1:41961';
      // Freeze only the display clock so the test remains usable after the synthetic grant expires.
      await page.clock.setFixedTime(new Date(report.expiresAt - 300000));
      await page.route('**/*', async route => {
        const req = route.request();
        const url = new URL(req.url());
        const get = req.method() === 'GET';
        if (url.origin !== origin) return route.abort();
        if (get && url.pathname === '/' + productId)
          return route.fulfill({
            contentType: 'text/html',
            body: '<meta name="viewport" content="width=device-width"><div id="root"></div><script src="/test.js"></script>',
          });
        if (get && url.pathname === '/test.js')
          return route.fulfill({
            contentType: 'application/javascript',
            body: bundle.outputFiles[0].text,
          });
        if (get && url.pathname === path + '/repositories')
          return route.fulfill({
            json: {
              enabled: true,
              privateRepositories: [],
              repositories: [
                {
                  id: source.repositoryId,
                  provider: 'GITHUB',
                  name: source.repository,
                  branch: 'main',
                  revision: source.revision,
                  updatedAt: Date.now(),
                },
              ],
            },
          });
        if (get && url.pathname === path)
          return route.fulfill({
            json: {
              available: true,
              ownerEvidence: true,
              choices: [],
              recent: requests.length
                ? [
                    {
                      ref,
                      selected: 1,
                      mode: 'SOURCE',
                      outcome: 'completed',
                      reviewAreas,
                      expiresAt: report.expiresAt,
                    },
                  ]
                : [],
              ...(url.searchParams.has('repositoryId')
                ? { source, sourceAvailable: true, codexSnapshot, reservationMicrosPerTurn: 100_000 }
                : {}),
            },
          });
        if (req.method() === 'POST' && url.pathname === path) {
          requests.push(req.postDataJSON());
          return route.fulfill({ json: report, status: 202 });
        }
        if (get && url.pathname === path + '/' + ref) {
          reads++;
          return route.fulfill({ json: reopened });
        }
        errors.push('unexpected route');
        return route.abort();
      });
      await page.goto(origin + '/' + productId);
      await page.getByRole('combobox', { name: /GitHub repository/ }).click();
      await page.getByRole('option', { name: /team\/orders/ }).click();
      const start = page.getByRole('button', { name: 'Review repository', exact: true });
      await start.waitFor();
      assert(await start.isDisabled());
      await page.getByRole('checkbox', { name: /I approve a read-only review/ }).check();
      await start.click();
      async function verifyReport() {
        await page.getByText('Review complete', { exact: true }).first().waitFor();
        await page.getByText(report.timeline[0].summary, { exact: true }).first().waitFor();
        for (const row of sourceUpdates) {
          await page
            .getByText(new RegExp(row.topic + ' ·', 'i'))
            .first()
            .waitFor();
          for (const f of row.findings) {
            await page
              .getByText(f.path + ':' + f.line, { exact: true })
              .first()
              .waitFor();
            assert((await page.locator('body').textContent()).includes(f.recommendation));
          }
        }
        assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      }
      await verifyReport();
      assert.equal(requests.length, 1);
      const { requestId, ...selection } = requests[0];
      assert.match(requestId, /^[0-9a-f-]{36}$/);
      assert.deepEqual(selection, {
        productId,
        scanId: null,
        evidenceIds: [source.repositoryId],
        approveReadOnlyReview: true,
        approveNativeCheckout: true,
        approvedReservationMicros: 100_000 * (1 + reviewAreas.length),
        approvedSourceRevision: source.revision,
        approvedCodexSnapshot: codexSnapshot,
        reviewAreas,
      });
      await page.getByRole('button', { name: 'All reviews', exact: true }).click();
      await page.getByRole('button', { name: /1 repository · completed/ }).click();
      await verifyReport();
      await page.reload();
      await page.getByRole('button', { name: /1 repository · completed/ }).click();
      await verifyReport();
      assert(reads > 0);
      assert.equal(requests.length, 1);
      assert.deepEqual(errors, []);
      console.log(
        'PASS owner approval, results, history, reload, no duplicate starts, no overflow at ' +
          width
      );
      await page.close();
    }
  } finally {
    await browser.close();
  }
}
run().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
