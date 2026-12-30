import { createRequire } from 'node:module';
const { chromium, firefox } = createRequire(process.env.PW)('@playwright/test');
import { spawnSync } from 'node:child_process';
const options = process.env.EXE
  ? { executablePath: process.env.EXE }
  : { channel: process.env.CHANNEL };
const isFox = process.env.CHANNEL === 'firefox';
const context = isFox
  ? await firefox.launchPersistentContext('/tmp/vp-fox', {
      headless: false,
      firefoxUserPrefs: {
        'dom.push.connection.enabled': true,
        'dom.push.enabled': true,
        'dom.push.serverURL': 'wss://push.services.mozilla.com/',
        'permissions.default.desktop-notification': 1,
      },
    })
  : await chromium.launchPersistentContext('/tmp/vp-profile-' + Date.now(), {
      ...options,
      headless: process.env.HEADLESS === '1',
      ignoreDefaultArgs: [
        '--disable-background-networking',
        '--disable-component-extensions-with-background-pages',
        '--disable-default-apps',
        '--disable-sync',
      ],
    });
if (!isFox) await context.grantPermissions(['notifications'], { origin: 'http://localhost:5173' });
const page = await context.newPage();
page.on('console', (m) => console.log('page:', m.text()));
await page.goto('http://localhost:5173/');
await page.waitForTimeout(2000);
const text = () => page.locator('#said').textContent();
console.log('open:', await text());
await page.click('#on');
page.on('requestfinished', (r) => console.log('asked', r.method(), r.url()));

await page.waitForFunction(
  () => !document.querySelector('#said').textContent.startsWith('at first'),
  null,
  { timeout: 30000 },
);
console.log('pressed:', await text());
const worker = () =>
  page.evaluate(async () => {
    const r = await navigator.serviceWorker.getRegistration();
    return [
      r?.active?.scriptURL,
      (await r?.getNotifications())?.map(({ title, body }) => ({ title, body })),
    ];
  });
console.log('worker:', JSON.stringify(await worker()));
const sent = spawnSync(
  'bun',
  ['node_modules/@okeru/pwa/dist/cli.js', 'push', 'Hello from okeru', '--open', '/inbox'],
  {
    encoding: 'utf8',
    cwd: process.cwd(),
  },
);
console.log('sent:', sent.stdout, sent.stderr);
let got;
for (let i = 0; i < 20; i++) {
  await page.waitForTimeout(1000);
  got = await worker();
  if (got[1]?.length) break;
}
console.log('shown:', JSON.stringify(got));
await page.reload();
await page.waitForTimeout(2000);
console.log('again:', await text());
await context.close();
