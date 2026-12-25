// Run with SkillStudioBrowserTest. Only the shell, GitHub and the heartbeat are fixtures.
const { chromium } = require('playwright');
const { build } = require('esbuild');
const path = require('node:path');
const assert = require('node:assert/strict');
const [port, productId, repositoryId] = process.argv.slice(2);
const root = 'http://127.0.0.1:' + Number(port);
const bundle = async () =>
  build({
    write: false,
    bundle: true,
    jsx: 'automatic',
    define: { 'process.env.NODE_ENV': '"production"', 'process.env': '{}' },
    stdin: {
      resolveDir: process.cwd(),
      loader: 'jsx',
      contents: [
        "import {createRoot} from 'react-dom/client';",
        "import {QueryClient, QueryClientProvider} from '@tanstack/react-query';",
        "import {CssBaseline,ThemeProvider,createTheme,Box} from '@mui/material';",
        "import palette from './src/themes/palette';",
        "import typography from './src/themes/typography';",
        "import overrides from './src/themes/compStyleOverride';",
        "import Studio from './src/features/platform/SkillStudioPage';",
        "import RepositoryReview from './src/features/platform/review/RepositoryReview';",
        "const base=palette('light','theme7');",
        "const theme=createTheme({palette:base.palette,typography:typography(base,8,'Roboto, Arial, sans-serif')});",
        'theme.components=overrides(theme,8,true);',
        "const repo={name:'example/orders',provider:'GITHUB',branch:'main',revision:'a'.repeat(40),updatedAt:Date.now(),id:'" +
          repositoryId +
          "'};",
        "createRoot(document.getElementById('root')).render(<QueryClientProvider client={new QueryClient()}>",
        "<ThemeProvider theme={theme}><CssBaseline/><Box component='main' sx={{maxWidth:1140,mx:'auto',p:{xs:2,md:4},bgcolor:'background.paper'}}>",
        " {location.pathname==='/admin/skills'?<Studio/>:<RepositoryReview productId='" +
          productId +
          "' repositories={[repo]} repository={repo} privateRepositories={[]} pending={false} onStart={()=>{throw Error('Unexpected review')}} />}",
        '</Box></ThemeProvider></QueryClientProvider>);',
      ].join('\n'),
    },
    plugins: [
      {
        name: 'local-shell',
        setup(b) {
          b.onLoad({ filter: /\.module\.scss$/ }, ({ path }) => {
            const css = require('sass').compile(path, {
              logger: require('sass').Logger.silent,
            }).css;
            const colors = {};
            require('postcss')
              .parse(css)
              .walkRules(':export', r =>
                r.walkDecls(d => {
                  colors[d.prop] = d.value;
                })
              );
            return { contents: JSON.stringify(colors), loader: 'json' };
          });
          b.onResolve(
            { filter: /^(next\/(link|navigation)|@\/hooks\/useAuth|@\/lib\/api-client)$/ },
            a => ({ path: a.path, namespace: 'test' })
          );
          b.onLoad({ filter: /.*/, namespace: 'test' }, a => ({
            resolveDir: process.cwd(),
            loader: 'jsx',
            contents:
              a.path === 'next/link'
                ? 'export default function Link({prefetch,...args}){return <a {...args}/>}'
                : a.path === 'next/navigation'
                  ? 'export const useRouter=()=>({}), useSearchParams=()=>new URLSearchParams()'
                  : a.path === '@/hooks/useAuth'
                    ? "export default ()=>({user:{id:'test'}})"
                    : "import axios from 'axios';export default axios.create({baseURL:'/api'});",
          }));
        },
      },
    ],
  });
async function run() {
  const app = (await bundle()).outputFiles[0].text;
  const browser = await chromium.launch(
    process.env.JOURNEY_CHROMIUM ? { executablePath: process.env.JOURNEY_CHROMIUM } : {}
  );
  const errors = [];
  const open = async admin => {
    const p = await browser.newPage({ viewport: { width: 1280, height: 950 } });
    p.setDefaultTimeout(12000);
    p.on('pageerror', e => {
      errors.push(e.message);
      console.error(e.message);
    });
    p.on('response', r => {
      if (r.status() >= 400) console.error(r.status(), new URL(r.url()).pathname);
    });
    await p.route('**/*', route => {
      const url = new URL(route.request().url());
      if (url.origin !== root) return route.abort();
      if (url.pathname.startsWith('/api/'))
        return route.continue({
          headers: {
            ...route.request().headers(),
            Authorization:
              'Bearer ' + (admin ? process.env.STUDIO_ADMIN : process.env.STUDIO_OWNER),
          },
        });
      if (url.pathname === '/test.js')
        return route.fulfill({ contentType: 'application/javascript', body: app });
      return route.fulfill({
        contentType: 'text/html',
        body: '<meta name="viewport" content="width=device-width"><div id="root"></div><script src="/test.js"></script>',
      });
    });
    await p.goto(root + (admin ? '/admin/skills' : '/reviews'));
    return p;
  };
  const btn = (p, name) => p.getByRole('button', { name, exact: true });
  const capture = async (p, name) => {
    for (const width of [1280, 390, 320]) {
      await p.setViewportSize({ width, height: 950 });
      await p.evaluate(() => document.fonts.ready);
      await p.mouse.move(0, 0);
      await p.evaluate(() => {
        document.activeElement.blur();
        scrollTo(0, 0);
      });
      assert(
        await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
        name + ' overflow: ' + width
      );
      if (width !== 320 && process.env.STUDIO_PROOF)
        await p.locator('main').screenshot({
          path: path.join(
            process.env.STUDIO_PROOF,
            name + (width > 600 ? '-desktop' : '-mobile') + '.png'
          ),
        });
    }
  };
  try {
    const owner = await open(false),
      admin = await open(true);
    await btn(owner, 'Review repository').waitFor();
    assert.equal(await owner.getByText('Cache efficiency').count(), 0);
    await btn(admin, 'New skill').click();
    const body = await admin.getByLabel('SKILL.md', { exact: true }).inputValue();
    await admin
      .locator('input[type=file]')
      .setInputFiles({ name: 'SKILL.md', mimeType: 'text/markdown', buffer: Buffer.from(body) });
    await btn(admin, 'Validate').click();
    await btn(admin, 'Test preview').click();
    await admin.getByText(/Prompt assembled locally/).waitFor();
    await capture(admin, 'studio');
    await btn(admin, 'Publish').click();
    await btn(admin.getByRole('dialog'), 'Publish').click();
    await admin.getByRole('button', { name: /Cache efficiency/ }).waitFor();
    await btn(owner, 'Refresh skills').click();
    await owner.getByRole('tab', { name: 'Choose skills' }).click();
    await owner.getByRole('searchbox').fill('Cache efficiency');
    await btn(owner, 'Select only Cache efficiency').click();
    await owner.getByRole('searchbox').fill('Reliability');
    await owner.getByRole('checkbox', { name: /^Reliability\b/ }).check();
    const order = owner.getByLabel('Review order');
    assert.deepEqual(await order.getByRole('listitem').allTextContents(), [
      'Overview',
      'Cache efficiency',
      'Reliability',
    ]);
    await capture(owner, 'owner');
    await admin.getByRole('button', { name: /Cache efficiency/ }).click();
    await btn(admin, 'Disable').click();
    await btn(admin.getByRole('dialog'), 'Disable').click();
    await admin.getByText('Skill disabled').waitFor();
    await btn(owner, 'Refresh skills').click();
    await owner.getByRole('tab', { name: 'Choose skills' }).click();
    await btn(owner, 'Select only Reliability').waitFor();
    await btn(owner, 'Select only Cache efficiency').waitFor({ state: 'detached' });
    assert.deepEqual(errors, []);
    console.log(
      'Studio: import, validate, preview, publish, owner refresh, selection and disable passed'
    );
  } finally {
    await browser.close();
  }
}
run().catch(e => {
  console.error(e);
  process.exitCode = 1;
});
