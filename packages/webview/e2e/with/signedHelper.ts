/** The helper of an app that is signed. Called by signing.ts. */
import { dirname, join } from 'node:path';

import { helperOf } from '../../src/about';
import { programIn } from '../../src/index';

export type Check = (what: string, isRight: boolean) => void;

/** A helper that Bun makes, which needs to write code of its own while it runs. */
export async function builtHelper(folder: string): Promise<string> {
  const outfile = join(folder, process.platform === 'win32' ? 'help.exe' : 'help');
  const entry = join(import.meta.dir, '../sample/helper/helper.ts');
  await Bun.build({ entrypoints: [entry], compile: { outfile } });
  if (process.platform !== 'darwin') return outfile;
  const entitlements = join(folder, 'help.plist');
  const keys = ['allow-jit', 'allow-unsigned-executable-memory'];
  await Bun.write(
    entitlements,
    `<?xml version="1.0" encoding="UTF-8"?>\n<plist version="1.0"><dict>${keys.map((key) => `<key>com.apple.security.cs.${key}</key><true/>`).join('')}</dict></plist>\n`,
  );
  await Bun.$`codesign --force --sign - --entitlements ${entitlements} ${outfile}`.quiet();
  return outfile;
}
/** Where it lies in the app that `program` is of. */
export const beside = (program: string): string =>
  join(dirname(program), helperOf('sample') + (process.platform === 'win32' ? '.exe' : ''));
export async function answers(helper: string): Promise<boolean> {
  const line = `${JSON.stringify({ id: 1, name: 'echo', value: 'yes', files: [] })}\n`;
  const said = await Bun.$`${helper} < ${new Response(line)}`.nothrow().text();
  return said.includes('{"id":1,"value":"yes"}');
}

/** On a Mac. */
export async function helperIsSigned(app: string, check: Check): Promise<void> {
  const helper = beside(programIn(app));
  const its =
    await Bun.$`codesign --display --verbose=4 --entitlements - --xml ${helper} 2>&1`.text();
  console.error(its);
  check(
    'the helper is signed too',
    its.includes('Developer ID Application: Okeru Test') &&
      /flags=\S*runtime/u.test(its) &&
      /^Timestamp=/mu.test(its),
  );
  check('it keeps what it may do', its.includes('allow-jit') && !its.includes('device.camera'));
  check('it runs so', await answers(helper));
}
