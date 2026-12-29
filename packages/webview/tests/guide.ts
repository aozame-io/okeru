/**
 * Looks at what stands beside the settings of a Mac while the person is there to allow an app to paste: `mise run test:guide`. Here the
 * person has to allow it, and a machine of GitHub does so itself.
 */
import { rm } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';

import { picture } from './hands';
import { found, ID, make } from './made';

type Bounds = { X: number; Y: number; Width: number; Height: number };
type Seen = { front: string; screen: string; settings: Bounds[]; guide: Bounds[] };

const URL = 'x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility';
const KEPT = '/Library/Application Support/com.apple.TCC/TCC.db';
/** Between the settings and the outer side of the frame. */
const AROUND = 7;
const problems: unknown[] = [];

async function permit(isAllowed: boolean): Promise<void> {
  if (process.env['CI'] === undefined) return;
  const which = `service = 'kTCCServiceAccessibility' AND client = '${ID}'`;
  const add = `INSERT INTO access (service, client, client_type, auth_value, auth_reason, auth_version, indirect_object_identifier, flags) VALUES ('kTCCServiceAccessibility', '${ID}', 0, 2, 4, 1, 'UNUSED', 0);`;
  await Bun.$`sudo sqlite3 ${KEPT} ${`DELETE FROM access WHERE ${which};${isAllowed ? add : ''}`}`;
  // It has read them already, and says so itself when the person does it
  await Bun.$`sudo killall tccd`.nothrow().quiet();
  const say = `import Foundation; DistributedNotificationCenter.default().postNotificationName(.init("com.apple.accessibility.api"), object: nil, userInfo: nil, deliverImmediately: true); RunLoop.main.run(until: Date() + 1)`;
  await Bun.$`swift -e ${say}`.nothrow();
}

if (process.platform === 'darwin') {
  await using made = await make(['paste']);
  const tool = join(made.folder, 'windows');
  await Bun.$`swiftc -o ${tool} ${join(import.meta.dir, 'paper/windows.swift')}`;
  const file = join(made.folder, 'guide.txt');
  await Bun.write(file, 'first');
  // The settings list only apps that lie where apps do
  const app = join(homedir(), 'Applications', 'okeru test.app');
  await Bun.$`ditto ${made.app} ${app}`;
  // The app of the terminal has the permission already, and an app that it opens itself would have it from there
  await Bun.$`open -n ${app} --args ${file}`;
  await found(file, (said): said is object => 'next' in said && said.next === 'settings');
  const processes = await Bun.$`pgrep -f ${file}`.text();
  const id = processes.trim().split('\n')[0] ?? '';
  const see = async (what: string): Promise<Seen> => {
    const seen = (await Bun.$`${tool} ${id}`.json()) as Seen;
    console.error(what, Bun.inspect(seen, { depth: 9, compact: true }));
    return seen;
  };
  /** The frame is around the settings. */
  const isAround = ({ settings: [settings], guide: [guide] }: Seen): boolean =>
    settings !== undefined &&
    guide !== undefined &&
    guide.X <= settings.X - AROUND &&
    guide.Y <= settings.Y - AROUND &&
    guide.X + guide.Width >= settings.X + settings.Width + AROUND &&
    guide.Y + guide.Height >= settings.Y + settings.Height + AROUND;
  const look = async (what: string, isIt: (seen: Seen) => boolean): Promise<void> => {
    const seen = await see(what);
    await picture(`guide-${what}`);
    if (!isIt(seen)) problems.push({ what, seen });
  };
  const isGone = ({ guide }: Seen): boolean => guide.length === 0;

  try {
    await look('before', isGone);
    await Bun.$`open ${URL}`;
    await Bun.sleep(6000);
    await look('settings', isAround);
    const to =
      'tell application "System Events" to tell (first process whose bundle identifier is "com.apple.systempreferences") to set position of window 1 to {8, 90}';
    await Bun.$`osascript -e ${to}`.nothrow();
    await Bun.sleep(1000);
    // There is room for the text at the right now
    await look('moved', (seen) => isAround(seen) && (seen.guide[0]?.Width ?? 0) > 1000);
    await Bun.$`open -a Finder`;
    await Bun.sleep(2000);
    await look('elsewhere', isGone);
    await Bun.$`open ${URL}`;
    await Bun.sleep(2000);
    await look('back', isAround);
    console.error('PERMIT', Date.now());
    await permit(true);
    console.error('PERMITTED', Date.now());
    await found(file, (said): said is object => 'next' in said && said.next === 'end');
    console.error('END', Date.now());
    /* oxlint-disable no-restricted-syntax, no-await-in-loop -- 調べ用 */
    for (let turn = 0; turn < 30; turn += 1) {
      const at = Date.now();
      const seen = (await Bun.$`${tool} ${id}`.json()) as Seen;
      console.error('SEEN', at, Date.now(), seen.guide.length, seen.front);
      await Bun.sleep(200);
    }
    await look('allowed', isGone);
  } catch (error) {
    problems.push(error);
  } finally {
    await permit(false);
    await Bun.$`kill ${id}`.nothrow();
    await rm(app, { recursive: true, force: true });
  }
}
if (problems.length === 0) console.error('okeru-webview: the guide stands beside the settings');
else {
  console.error(Bun.inspect(problems, { depth: 9 }));
  process.exitCode = 1;
}
