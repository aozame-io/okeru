/**
 * Makes one small app with all the packages at once, installed as they are published, in a folder that knows nothing of this repository:
 * a PWA, an app with a window, its installer, and the projects for phones. `mise run test:together`. A screen is needed for the window.
 */
import { cp, mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import type { open as Open } from '../src/test';

const PACKAGES = join(import.meta.dir, '../..');
const APP = join(PACKAGES, 'pwa/e2e/apps/together');
const BUN = process.execPath;
const NAMES = ['pwa', 'webview', 'mobile'];
const VERSION = '1.2.3';

const problems: unknown[] = [];
const same = (what: string, is: unknown, wanted: unknown): void => {
  const isRight = Bun.deepEquals(is, wanted);
  console.error(`okeru: ${isRight ? 'yes' : 'NO'}: ${what}`);
  if (!isRight) problems.push({ what, is, wanted });
};

// With a space and other letters, as the folders of people have
const folder = await mkdtemp(join(tmpdir(), 'okeru アプリ '));
const run = (...command: string[]): Promise<string> => Bun.$`${command}`.cwd(folder).text();
/**
 * A command of a package, as people type it: without `--bun`, so on a computer that has Node too, that is what runs it. An app that only
 * works with Bun would look fine here otherwise.
 */
const command = (name: string, ...rest: string[]): Promise<string> =>
  run(BUN, 'x', '--no-install', name, ...rest);

try {
  await cp(APP, folder, { recursive: true });
  const files = await Promise.all(
    NAMES.map(async (name) => {
      const file = join(folder, `okeru-${name}.tgz`);
      await Bun.$`${BUN} pm pack --cwd ${join(PACKAGES, name)} --filename ${file} --quiet`.quiet();
      return file;
    }),
  );
  await run(BUN, 'add', '--dev', ...files);
  // As `bun create vite` sets it up, more or less
  const types =
    '--noEmit --strict --skipLibCheck --target es2024 --lib es2024,dom,dom.iterable --types bun --module preserve --moduleResolution bundler';
  const sources = ['okeru.config.ts', 'vite.config.ts', 'src/main.ts'];
  await run(BUN, 'check', '--no-script', ...types.split(' '), ...sources);

  await run(BUN, 'run', 'build');
  const dist = await readdir(join(folder, 'dist'));
  same(
    'the build is a PWA',
    ['index.html', 'manifest.webmanifest', 'sw.js'].filter((name) => !dist.includes(name)),
    [],
  );
  const doctor = await command('okeru', 'doctor', 'dist');
  same('the doctor finds nothing wrong', doctor.includes('✗'), false);

  const native = join(folder, 'native');
  const inside = await readdir(native);
  const mac = inside.find((name) => name.endsWith('.app'));
  const app = join(native, mac ?? (process.platform === 'win32' ? 'notes.exe' : 'notes'));
  const home = mac === undefined ? native : join(app, 'Contents/Resources');
  const about = (await Bun.file(join(home, 'okeru.json')).json()) as Record<string, unknown>;
  same(
    'the window knows the app by its config, its manifest and its package.json',
    [about['id'], about['name'], about['version'], about['background']],
    ['io.example.notes', 'Notes', VERSION, [10, 123, 92]],
  );
  const { open } = (await import(join(folder, 'node_modules/@okeru/webview/dist/test.js'))) as {
    open: typeof Open;
  };
  {
    await using opened = await open({ app });
    const page = await opened.window();
    same('the page is there', await page.text('h1'), 'Notes');
    const state = await page.text('#state', 'installed: true');
    same('startPwa() knows that it is in a window', state, 'installed: true, ready: false');
    await page.fill('input', '牛乳');
    same('it keeps what is written', await page.text('#kept', '牛乳'), '牛乳');
    same(
      'no service worker stands between the window and its files',
      await page.evaluate(
        () => 'serviceWorker' in navigator && navigator.serviceWorker.controller !== null,
      ),
      false,
    );
  }

  // On Windows it needs NSIS, and on a Mac the hands of Finder. install.ts tries both
  if (process.platform === 'linux') {
    await command('okeru-webview', 'installer', 'native');
    const release = await readdir(join(folder, 'release'));
    same(
      'there is an installer of this version',
      release.map((name) => name.includes(VERSION) && name.endsWith('.deb')),
      [true],
    );
  }

  await command('okeru-mobile');
  const mobile = join(folder, 'mobile');
  const [gradle, plist, page] = await Promise.all(
    ['android/app/build.gradle.kts', 'ios/App/Info.plist', 'ios/App/page/index.html'].map((path) =>
      Bun.file(join(mobile, path)).text(),
    ),
  );
  same(
    'the projects for phones have the same id and version',
    [
      gradle?.includes('applicationId = "io.example.notes"'),
      gradle?.includes(`versionName = "${VERSION}"`),
      plist?.includes(VERSION),
    ],
    [true, true, true],
  );
  same('and the same page', page, await Bun.file(join(folder, 'dist/index.html')).text());
} finally {
  await rm(folder, { recursive: true, force: true });
}
if (problems.length === 0) console.error('okeru: the packages work together');
else {
  console.error(Bun.inspect(problems, { depth: 9 }));
  process.exitCode = 1;
}
