// Local-only paired with JourneyBrowserTest. Render real screens against Spring on loopback.
const { chromium } = require('playwright');
const { build } = require('esbuild');
const assert = require('node:assert/strict');
const path = require('node:path');
const port = Number(process.argv[2]);
const manual = process.argv[3] === 'manual';
const walkthrough = process.argv[3] === 'walkthrough' ? require('./journey-walkthrough.cjs') : null;
assert(Number.isInteger(port) && port > 0);
const root = 'http://127.0.0.1:' + port;
const shell = `
import React from 'react';
import {createRoot} from 'react-dom/client';
import {QueryClient,QueryClientProvider} from '@tanstack/react-query';
import Journey from './src/features/platform/journey/JourneyPage';
import Inbox from './src/features/platform/journey/Inbox';
import {CssBaseline} from '@mui/material';
createRoot(document.getElementById('root')).render(<QueryClientProvider client={new QueryClient()}>
  <CssBaseline/><main style={{padding:16}}>{location.pathname.endsWith('inbox')?<Inbox/>:<Journey/>}</main>
</QueryClientProvider>);
`;
const bridge = `
import React,{useSyncExternalStore} from 'react';
function subscribe(f){window.addEventListener('popstate',f);return ()=>window.removeEventListener('popstate',f)}
export function useSearchParams(){return new URLSearchParams(useSyncExternalStore(subscribe,()=>location.search))}
export function useParams(){return {id:location.pathname.match(/^\\/products\\/([a-f0-9-]+)\\/journey$/)?.[1]}}
function route(url){history.pushState({},'',url);dispatchEvent(new PopStateEvent('popstate'));scrollTo(0,0)}
export function useRouter(){return {push:route,replace:route}}
export const auth=()=>({user:{role:window.actor==='owner'?'PRODUCT_OWNER':'SPECIALIST',id:window.actor}});
export const Link=React.forwardRef(({href,...props},ref)=><a {...props} ref={ref} href={href} onClick={e=>{e.preventDefault();route(href)}}/>);
export async function getJson(p,body){
 const response=await fetch('/api'+p,body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{});
 if(!response.ok)throw Error(response.status);
 return response.json();
}
export const postJson=getJson;
export const client={post:async (p,d)=>({data:await getJson(p,d)})};
`;
async function run() {
  const isolated = walkthrough?.session(root, process.argv[4]);
  const result = await build({
    write: false,
    bundle: true,
    jsx: 'automatic',
    define: { 'process.env.NODE_ENV': '"production"' },
    stdin: { contents: shell, resolveDir: process.cwd(), loader: 'jsx' },
    plugins: [
      {
        name: 'isolated-shell',
        setup(b) {
          b.onResolve(
            {
              filter: /^(next\/(link|navigation)|@\/hooks\/useAuth|@\/lib\/api-client|\.\.\/api)$/,
            },
            a => (a.importer.includes('/journey/') ||
              (a.path === '../api' && a.importer.endsWith('/review/useReviewOptions.ts'))
              ? { path: a.path, namespace: 'shell' } : null)
          );
          b.onLoad({ filter: /.*/, namespace: 'shell' }, a => ({
            contents:
              bridge +
              '\nexport default ' +
              ({ 'next/link': 'Link', '@/hooks/useAuth': 'auth', '@/lib/api-client': 'client' }[
                a.path
              ] || 'null'),
            loader: 'jsx',
            resolveDir: process.cwd(),
          }));
        },
      },
    ],
  });
  const browser = await chromium.launch({
    ...(process.env.JOURNEY_CHROMIUM ? { executablePath: process.env.JOURNEY_CHROMIUM } : {}),
  });
  const errors = [];
  async function visit(actor, width) {
    const p = await browser.newPage({ viewport: { width, height: 850 }, serviceWorkers: 'block' });
    p.setDefaultTimeout(6500);
    p.on('pageerror', e => {
      if (!isolated) console.error(e.message);
      errors.push(e.message);
    });
    await p.route('**/*', async route => {
      const u = new URL(route.request().url());
      if (u.origin !== root) return route.abort();
      if (u.pathname.startsWith('/api/journeys')) {
        if (isolated) return isolated.forward(route);
        const token = actor === 'owner' ? process.env.JOURNEY_OWNER : process.env.JOURNEY_PEER;
        return route.continue({
          headers: { ...route.request().headers(), Authorization: 'Bearer ' + token },
        });
      }
      if (u.pathname === '/test.js')
        return route.fulfill({
          contentType: 'application/javascript',
          body: result.outputFiles[0].text,
        });
      return route.fulfill({
        contentType: 'text/html',
        body:
          '<meta name="viewport" content="width=device-width"><div id="root"></div><script>window.actor="' +
          actor +
          '"</script><script src="/test.js"></script>',
      });
    });
    p.on('response', r => {
      if (!isolated && r.status() >= 400) console.error(r.status(), new URL(r.url()).pathname);
    });
    await p.goto(isolated?.home || root + '/journey' + (actor === 'peer' ? '/inbox' : ''));
    return p;
  }
  const click = (p, name) =>
    p.getByRole('button', { name, exact: typeof name === 'string' }).click();
  const field = (p, name) => p.locator('[name="' + name + '"]:visible');
  const fill = async (p, values) => {
    for (const [k, v] of Object.entries(values)) await field(p, k).fill(String(v));
  };
  const choose = async (p, label, value) => {
    await p.getByRole('combobox', { name: label }).click();
    await p.getByRole('option', { name: value }).click();
    await p.getByRole('listbox', { includeHidden: true }).waitFor({ state: 'detached' });
  };
  const capture = async (p, name) => {
    await p.evaluate(() => scrollTo(0, 0));
    assert(
      await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      name + ' overflows'
    );
    if (process.env.JOURNEY_IMAGES)
      await p.screenshot({ path: path.join(process.env.JOURNEY_IMAGES, name + '.png') });
  };
  const check = async (p, text) => p.getByText(text).filter({ visible: true }).first().waitFor();
  const step = async (p, action) => {
    await click(p, 'Choose another step');
    await click(p, action);
  };
  try {
    if (isolated) {
      await isolated.run(await visit('owner', 390), { click, field, choose, check, capture });
    } else if (manual) {
      const peer = await visit('peer', 1240);
      await click(peer, 'Manage my offer');
      await choose(peer, /Price basis/, 'Hourly');
      await fill(peer, {
        deliverable: 'A buyer profile and three interview questions',
        language: 'English',
        window: 'Two working days',
        rate: 90,
        minMinutes: 40,
        maxMinutes: 60,
        terms: 'Excludes tax',
        valid: '2099-02-01',
      });
      await click(peer, 'Publish offer');
      await check(peer, 'Saved.');
      const p = await visit('owner', 390);
      await check(p, '$60.00 to $90.00 USD');
      await fill(p, { goal: 'Who would pay to collect client files?' });
      await capture(p, 'first-decision-phone');
      await click(p, 'See help options');
      await check(p, /Excludes tax/);
      await click(p, 'Continue independently');
      assert.equal(await field(p, 'goal').inputValue(), 'Who would pay to collect client files?');
      await click(p, 'Save my decision');
      await check(p, 'Choose another step');
      await p.setViewportSize({ width: 1280, height: 820 });
      await capture(p, 'first-decision');
      await click(p, 'See help options');
      await fill(p, { ceiling: 90, question: 'Who approves this purchase?', due: '2099-01-01' });
      await click(p, 'Preview what will be shared');
      await check(p, 'Send quote request');
      await capture(p, 'sharing-preview');
      await click(p, 'Send quote request');
      await check(p, 'Cancel request');
      await peer.reload();
      await click(peer, /Who approves/);
      assert.equal(await peer.getByText(/collect client files/).count(), 0);
      await fill(peer, {
        scope: 'Three interview questions',
        total: 80,
        due: '2099-01-01',
        valid: '2098-12-20',
      });
      await click(peer, 'Send quote');
      await check(peer, /quoted/);
      await p.reload();
      await check(p, 'Agree to this quote');
      await capture(p, 'quote');
      await click(p, 'Decline quote');
      await check(p, /declined/);
      await p.getByRole('link', { name: 'Back to decision' }).click();
      await step(p, 'Add evidence');
      await fill(p, { text: 'Private alternative', source: 'Interview', limits: 'Single studio' });
      await click(p, 'Save evidence');
      await step(p, 'Design a test');
      await fill(p, {
        buyer: 'Studio owner',
        offer: 'File collection',
        channel: 'Direct',
        metric: 'Payment',
        denominator: 8,
        threshold: 2,
        days: 14,
        effort: 'Two hours',
        fallback: 'Revise',
        guide: 'Who paid?',
      });
      await click(p, 'Review test');
      await click(p, 'Start today with these criteria');
      await click(p, 'Record results');
      await fill(p, { reached: 8, converted: 2, notes: 'Two trials' });
      await click(p, 'Compare results');
      await check(p, /Try a small pilot/);
      await p.reload();
      await check(p, /Try a small pilot/);
      assert.equal(await p.getByText('Ask LoomAI').count(), 0);
      await click(p, 'Check a customer task');
      await fill(p, {
        task: 'Send a handoff',
        attempts: 8,
        completed: 6,
        assisted: 2,
        source: 'Handoff log',
        notes: 'Two needed help opening the link',
      });
      await click(p, 'Save task results');
      await check(p, /4 of 8 finished without help/);
      await step(p, 'Time and cost');
      await p.getByText('Support time and capacity', {exact:true}).click();
      await p.getByText('Busy month · forecast only', {exact:true}).click();
      await fill(p, {
        customers: 20,
        price: 49,
        fixed: 100,
        variable: 8,
        shared: 240,
        minutes: 45,
        capacity: 720,
        hourly: 30,
        stressVariable: 14,
        stressMinutes: 90,
        period: 'December',
        sources: 'Forecast',
        exclusions: 'Tax',
      });
      await click(p, 'Calculate and save');
      await check(p, /420.00 after/);
      await check(p, '34 h needed · 22 h over capacity');
      await capture(p, 'capacity');
      await p.setViewportSize({ width: 390, height: 844 });
      await click(p, 'Review launch decision');
      await check(p, /Add a successful recovery/);
      await click(p, 'Record a recovery check');
      await choose(p, /Effect on your case/, 'Supports');
      await fill(p, {
        text: 'Restored one sample file',
        source: 'Pilot rehearsal',
        limits: 'One studio',
      });
      await click(p, 'Save evidence');
      await check(p, /Latest recovery check/);
      await choose(p, /Decision/, 'Limited pilot');
      await fill(p, {
        reason: 'Two customers paid',
        limits: 'Two studios only',
        responder: 'Founder',
        exceptions: 'Not enough time for twenty studios',
        next: '2099-01-01',
      });
      await capture(p, 'decision-phone');
      await click(p, 'Confirm and record decision');
      await check(p, /Decision: Limited pilot/);
      await p.reload();
      await check(p, /Decision: Limited pilot/);
      await check(p, 'Review pilot results');
    } else {
      const p = await visit('owner', 390);
      await click(p, 'Ask LoomAI');
      await choose(p, /What would help/, 'Interpret this demand test');
      await p.getByRole('checkbox', { name: /result/ }).check();
      await click(p, 'Send selected context to LoomAI');
      await check(p, 'Measure a second file collection');
      await capture(p, 'suggestion-phone');
      await click(p, 'Dismiss suggestion');
      await click(p, 'Continue without AI');
      await check(p, 'Allow AI help');
      await p.reload();
      await check(p, 'Allow AI help');
    }
    assert.equal(errors.length, 0);
  } catch (e) {
    if (isolated) throw e;
    for (const context of browser.contexts())
      for (const p of context.pages())
        console.error((await p.locator('body').innerText()).slice(0, 550));
    throw e;
  } finally {
    await browser.close();
  }
}
run().catch(e => {
  if (walkthrough) {
    const where = e.stack?.match(/journey-walkthrough\.cjs:\d+/)?.[0];
    if (where) console.error('Walkthrough: stopped at ' + where);
  }
  console.error(
    walkthrough ? 'Walkthrough stopped. Check the local ledger before any follow-up.' : e.message
  );
  process.exitCode = 1;
});
