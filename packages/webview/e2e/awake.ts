/**
 * Keeps the computer awake from the page of an app, and looks at the system for who does so: `mise run test:window -- awake`. In the end the app is
 * killed, and then nobody may do so any more.
 */
import { basename, join } from 'node:path';

import { busAlone, desktop } from './with/desktop';
import { found, ID, make } from './with/made';

const { platform } = process;
type Said = { next: string };
const isSaid = (what: object): what is Said => 'next' in what && typeof what.next === 'string';
const problems: unknown[] = [];
const NAME = 'Sample';

/** What the system says of the app: `system`, `screen`, both or nothing. */
type Look = (program: string) => Promise<string[]>;
const onMac: Look = async () => {
  const said = await Bun.$`pmset -g assertions`.text();
  const own = said.split('\n').filter((line) => line.includes(`named: "${NAME}"`));
  return own.map((line) => (line.includes('PreventUserIdleDisplaySleep') ? 'screen' : 'system'));
};
const onWindows: Look = async (program) => {
  // DISPLAY:, SYSTEM: and others, each with the programs under it by the path from the disk on
  const said = await Bun.$`powercfg /requests`.text();
  const parts = said.split(/^(?=[A-Z]+:)/mu).filter((part) => part.includes(basename(program)));
  return parts.map((part) => (part.startsWith('DISPLAY') ? 'screen' : 'system'));
};

/** `states`: what the system says in each step. */
async function go(
  states: Readonly<Record<string, readonly string[]>>,
  look: Look,
  way: Readonly<Record<string, string>> = {},
): Promise<void> {
  await using made = await make(['awake'], way);
  const file = join(made.folder, 'awake.txt');
  await Bun.write(file, 'first');
  const app = made.open(file);
  const check = async (step: string): Promise<void> => {
    const now = await look(made.program);
    console.error(step, now);
    if (!Bun.deepEquals(now.toSorted(), states[step])) problems.push({ step, now, states });
  };
  await ['system', 'screen', 'system again', 'nothing', 'killed'].reduce(async (before, step) => {
    await before;
    const { next } = await found(file, (what): what is Said => isSaid(what));
    if (next !== step) throw new Error(`the page is at ${next}, and not at ${step}`);
    if (step !== 'killed') await check(step);
    await (step === 'killed' ? undefined : Bun.write(file, 'go'));
  }, Promise.resolve());
  app.kill('SIGKILL');
  await app.exited;
  await Bun.sleep(1000);
  await check('killed');
}

if (platform === 'linux') {
  const on = async (kind: string, system: string[], screen: string[]): Promise<void> => {
    const { address, lines, end } = await desktop('awake.py', kind);
    const look: Look = () => Promise.resolve(JSON.parse(lines().at(-1) ?? '[]') as string[]);
    const states = { system, screen, 'system again': system, nothing: [], killed: [] };
    await go(states, look, { DBUS_SESSION_BUS_ADDRESS: address });
    await end();
  };
  await on('gnome', [`${NAME} system`], [`${NAME} screen`]);
  await on('kde', [`${NAME} PowerManagement`], [`${NAME} PowerManagement`, `${NAME} ScreenSaver`]);
} else {
  const system = ['system'];
  const screen = platform === 'darwin' ? ['screen'] : ['screen', 'system'];
  const states = { system, screen, 'system again': system, nothing: [], killed: [] };
  await go(states, platform === 'darwin' ? onMac : onWindows);
}
/** What the page of an app says that cannot have it. */
async function refused(allow: string[], way: Record<string, string>, name: string): Promise<void> {
  await using made = await make(allow, way);
  const file = join(made.folder, 'awake.txt');
  await Bun.write(file, 'first');
  made.open(file);
  const { next } = await found(file, (what): what is Said => isSaid(what));
  if (next !== name) problems.push({ allow, next, name });
}
await refused([], {}, 'NotAllowedError');
if (platform === 'linux') {
  const bus = await busAlone(`--config-file=${join(import.meta.dir, 'with/bus.conf')}`);
  await refused(['awake'], { DBUS_SESSION_BUS_ADDRESS: bus.address }, 'Error: unsupported');
  bus.end();
}
if (problems.length === 0) console.error(`okeru-webview: ${ID} keeps the computer awake`);
else {
  console.error(Bun.inspect(problems, { depth: 9 }));
  process.exitCode = 1;
}
