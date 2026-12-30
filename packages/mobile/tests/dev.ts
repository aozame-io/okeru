/**
 * 固めた @okeru/mobile の `dev` で、Vite の画面を本物のアプリに出し、保存した物がすぐ映るのを見る。
 *
 *   bun packages/mobile/tests/dev.ts <iphone|ipad|android> [own]
 *
 * `own` は、自分の iPhone や iPad で開く道を通す。実機の代わりにシミュレーターを使うので、Apple の署名と devicectl の動きのほかを見る。
 */
import { expect } from 'bun:test';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/* oxlint-disable no-console -- 端末の試験の経過を、記録に残す */
const [device = '', own] = process.argv.slice(2);
const isAndroid = device === 'android';
const PACKAGE = join(import.meta.dir, '..');
const folder = await mkdtemp(join(tmpdir(), 'okeru-mobile-try-'));
const told = join(folder, 'told.txt');

const FILES = {
  'package.json': '{ "private": true, "type": "module", "version": "1.2.3" }',
  'okeru.config.ts': `import { defineConfig } from '@okeru/mobile/config';
export default defineConfig({ mobile: { id: 'io.example.trying' } });
`,
  'public/manifest.webmanifest': JSON.stringify({
    name: 'Notes',
    icons: [{ src: 'icon.png', sizes: '512x512' }],
  }),
  'vite.config.ts': `import { appendFile } from 'node:fs/promises';
import { text } from 'node:stream/consumers';
export default { plugins: [{ name: 'told', configureServer({ middlewares, ws }) {
  ws.on('connection', () => void appendFile(${JSON.stringify(told)}, '{"listens":true}\\n'));
  middlewares.use('/~said', async (request, response) => {
    const data = new URL(request.url, 'http://a').searchParams.get('data');
    if (data !== null) await appendFile(${JSON.stringify(told)}, data + '\\n');
    response.end(await text(request));
  });
} }] };
`,
  // できるだけ厳しい決まりを書いたページにも、Vite が入れる
  'index.html': `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta http-equiv="Content-Security-Policy" content="default-src 'self'" />
    <link rel="stylesheet" href="/main.css" />
  </head>
  <body><h1>first page</h1><script type="module" src="/main.ts"></script></body>
</html>
`,
  'main.css': 'h1 { color: rgb(1, 2, 3); }',
  'text.ts': "export const text = 'first text';",
  'main.ts': `import { text } from './text';
const load = crypto.randomUUID();
const at = document.querySelector('h1');
async function tell(now) {
  const sent = await fetch('/~said', { method: 'POST', body: 'sent' });
  const data = JSON.stringify({
    load, text: now, page: at.textContent, origin: location.origin, app: globalThis.okeruApp,
    colour: getComputedStyle(at).color, language: document.documentElement.lang, sent: [sent.status, await sent.text()],
  });
  await fetch('/~said?data=' + encodeURIComponent(data));
}
import.meta.hot?.accept('./text', (now) => void tell(now.text));
if (document.readyState === 'complete') void tell(text);
else addEventListener('load', () => void tell(text), { once: true });
`,
};

type Told = { load: string; text: string; page: string; sent: unknown; listens?: true };
async function heard(isIt: (one: Told) => boolean, seconds = 180): Promise<Told> {
  const end = Date.now() + seconds * 1000;
  // oxlint-disable-next-line no-restricted-syntax -- 間を空けて見に行き、見えたところで止める
  while (Date.now() < end) {
    // oxlint-disable-next-line no-await-in-loop -- 同上
    const text = await Bun.file(told).text();
    const lines = text.split('\n').filter((line) => line !== '');
    const one = lines.map((line) => JSON.parse(line) as Told).find(isIt);
    if (one !== undefined) return one;
    if (child.exitCode !== null) throw new Error('dev が先に終わった');
    // oxlint-disable-next-line no-await-in-loop -- 同上
    await Bun.sleep(200);
  }
  throw new Error(`画面から届かない: ${await Bun.file(told).text()}`);
}
async function change(name: string, from: string, to: string): Promise<void> {
  const text = await Bun.file(join(folder, name)).text();
  await Bun.write(join(folder, name), text.replace(from, to));
}
const temporary = async (): Promise<string[]> => {
  const inside = await readdir(tmpdir());
  return inside.filter((name) => name.startsWith('okeru-mobile-dev-'));
};

/** 同じネットワークのほかの人に、作っている物を見せない。 */
async function onlyWithTheSecret(): Promise<void> {
  const listening = await Bun.$`lsof -nP -a -p ${child.pid} -iTCP -sTCP:LISTEN`.quiet().text();
  const [, open = ''] = /TCP ((?!127\.|\[::1\])\S+:\d+) /u.exec(listening) ?? [];
  expect(open).not.toBe('');
  const answers = await Promise.all(['', 'main.ts'].map((path) => fetch(`http://${open}/${path}`)));
  expect(answers.map(({ status }) => status)).toEqual([403, 403]);
}

await Promise.all(Object.entries(FILES).map(([name, text]) => Bun.write(join(folder, name), text)));
await Bun.write(told, '');
await Bun.write(
  join(folder, 'public/icon.png'),
  Bun.file(join(import.meta.dir, 'sample/icon.png')),
);
const file = join(folder, 'package.tgz');
await Bun.$`${process.execPath} pm pack --cwd ${PACKAGE} --filename ${file} --quiet`.quiet();
await Bun.$`${process.execPath} add ${file} vite@8.4.4`.cwd(folder).quiet();

const NAME = 'Someone’s phone';
/** 実機のふりをする `xcrun` と `xcodebuild`。頼まれたことを、開いているシミュレーターでする。 */
async function ownPhone(): Promise<{ args: string[]; env: Record<string, string> }> {
  const tools = [
    [['devicectl', 'list', 'devices', '--help'], ['--json-output']],
    [['devicectl', 'device', 'install', 'app', '--help'], ['--device']],
    [
      ['devicectl', 'device', 'process', 'launch', '--help'],
      ['--device', '--terminate-existing'],
    ],
    [
      ['xcodebuild', '-help'],
      ['-allowProvisioningUpdates', '-allowProvisioningDeviceRegistration'],
    ],
  ] as const;
  await Promise.all(
    tools.map(async ([args, wanted]) => {
      const { stdout, stderr } = await Bun.$`xcrun ${args}`.quiet().nothrow();
      const said = `${stdout.toString()}${stderr.toString()}`;
      wanted.forEach((one) => expect(said).toContain(one));
    }),
  );
  // 本物の devicectl の一覧も読む。実機はつながっていない
  const none = await Bun.$`${process.execPath} ${cli} dev ${device} --on nobody`
    .cwd(folder)
    .quiet()
    .nothrow();
  expect(none.exitCode).toBe(1);
  expect(none.stderr.toString()).toContain('nobody. There is: iP');

  const listed = await Bun.$`xcrun simctl list devices booted --json`.quiet().text();
  const { devices } = JSON.parse(listed) as {
    devices: Record<string, { name: string; udid: string }[]>;
  };
  const like = device === 'ipad' ? 'iPad' : 'iPhone';
  const udid = Object.values(devices)
    .flat()
    .find(({ name }) => name.startsWith(like))?.udid;
  if (udid === undefined) throw new Error(`開いている ${like} のシミュレーターが無い`);
  const list = JSON.stringify({
    result: {
      devices: [
        {
          identifier: 'A1',
          hardwareProperties: { udid, deviceType: like, reality: 'physical' },
          deviceProperties: { name: NAME, developerModeStatus: 'enabled' },
          connectionProperties: { pairingState: 'paired', tunnelState: 'disconnected' },
        },
      ],
    },
  });
  const [xcrun, xcodebuild] = await Promise.all(
    ['xcrun', 'xcodebuild'].map((name) => Bun.$`which ${name}`.text()),
  );
  const bin = join(folder, 'bin');
  await Bun.write(join(folder, 'phones.json'), list);
  await Bun.write(
    join(bin, 'xcrun'),
    `#!/bin/bash
[ "$1" = devicectl ] || exec ${xcrun?.trim() ?? ''} "$@"
case "$2 $3 $4" in
  "list devices "*) cp '${folder}/phones.json' "$5" ;;
  "device install app") exec ${xcrun?.trim() ?? ''} simctl install "$6" "$7" ;;
  "device process launch") exec ${xcrun?.trim() ?? ''} simctl launch "$7" "$8" ;;
  *) exit 9 ;;
esac
`,
  );
  // 署名はできないので外し、できた物を、実機向けの物が出るフォルダーに置く
  await Bun.write(
    join(bin, 'xcodebuild'),
    `#!/bin/bash
args=()
for one in "$@"; do case "$one" in -allowProvisioning*) ;; *) args+=("$one") ;; esac; done
${xcodebuild?.trim() ?? ''} "\${args[@]}" || exit 1
cp -R build/Build/Products/Debug-iphonesimulator build/Build/Products/Debug-iphoneos
`,
  );
  await Bun.$`chmod +x ${join(bin, 'xcrun')} ${join(bin, 'xcodebuild')}`;
  // 名前の ’ は、' と打っても見つかる
  return {
    args: ['--on', NAME.replace('’', "'"), '--team', 'A1B2C3D4E5'],
    env: { PATH: `${bin}:${process.env['PATH'] ?? ''}` },
  };
}

const cli = join(folder, 'node_modules/@okeru/mobile/dist/cli.js');
const { args, env } = own === undefined ? { args: [], env: {} } : await ownPhone();
const started = Date.now();
const child = Bun.spawn([process.execPath, cli, 'dev', device, ...args], {
  cwd: folder,
  env: { ...process.env, ...env },
  stdio: ['ignore', 'inherit', 'inherit'],
});
try {
  // 組み立てるのに、遅い機械では何分もかかる
  const first = await heard(({ text }) => text === 'first text', 900);
  console.log(`画面が出るまで: ${String(Math.round((Date.now() - started) / 1000))} 秒`);
  expect(first).toEqual({
    ...first,
    page: 'first page',
    origin: isAndroid ? 'https://app.localhost' : 'app://localhost',
    app: isAndroid ? 'android' : 'ios',
    colour: 'rgb(1, 2, 3)',
    language: 'en',
  } as Told);
  // Android は、アプリの自分のアドレスへ送った中身を渡してくれない
  const [status, answer] = isAndroid ? [501, 'full address'] : [200, 'sent'];
  expect(first.sent).toEqual([status, expect.stringContaining(answer)]);

  await heard(({ listens }) => listens === true);
  const saved = Date.now();
  await change('text.ts', 'first', 'second');
  const second = await heard(({ text }) => text === 'second text');
  console.log(`保存してから映るまで: ${String(Date.now() - saved)} ms`);
  expect(second.load).toBe(first.load); // 開き直さずに、そこだけ変わる
  await change('index.html', 'first page', 'second page');
  const third = await heard(({ page }) => page === 'second page');
  expect(third.load).not.toBe(first.load);

  if (own !== undefined) await onlyWithTheSecret();
  child.kill('SIGINT');
  expect(await child.exited).toBe(0);
  expect(await temporary()).toEqual([]);
  console.log(`${device} で、作りながら見られた`);
} finally {
  child.kill();
  await rm(folder, { recursive: true, force: true });
}
