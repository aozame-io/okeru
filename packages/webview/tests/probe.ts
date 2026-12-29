import { glassProblems } from './glass';
import { barProblems } from './titleBar';

const glass: Record<string, string>[] =
  process.platform === 'win32'
    ? [
        {},
        { PROBE_BLUE: '1' },
        { PROBE_FRAME: '1' },
        { PROBE_NRB: '1' },
        { PROBE_BARE: '1' },
        { WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: '--ignore-gpu-blocklist --use-angle=swiftshader' },
        { WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: '--disable-gpu' },
      ]
    : [{}];
const bar: Record<string, string>[] =
  process.platform === 'win32' ? [{}, { PROBE_NOUNSEEN: '1' }] : [{}];
const tried = async (
  name: string,
  task: (env: Record<string, string>) => Promise<unknown[]>,
  all: Record<string, string>[],
): Promise<void> =>
  all.reduce(async (before, env) => {
    await before;
    console.error('PROBE ====', name, JSON.stringify(env));
    const said = await task(env).catch(String);
    console.error('PROBE result', JSON.stringify(said));
  }, Promise.resolve());
await tried('bar', barProblems, bar);
await tried('glass', glassProblems, glass);
