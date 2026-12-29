/** The app of ../update.ts on this computer: where it is once it is installed, and which version. */
import { homedir } from 'node:os';
import { join } from 'node:path';

const { platform } = process;
export const ID = 'io.example.updating';
/** Without it, this is an administrator already. */
const root = process.getuid?.() === 0 ? [] : ['sudo'];
const local = process.env['LOCALAPPDATA'] ?? '';
export const NAME = '更新 Updating';
const apps = join(homedir(), 'Applications');
const place =
  { darwin: join(apps, `${NAME}.app`), win32: join(local, 'Programs', ID) }[platform as string] ??
  `/opt/${ID}`;
const PROGRAM = '更新-updating';
export const program =
  { darwin: join(place, 'Contents/MacOS', PROGRAM), win32: join(place, `${PROGRAM}.exe`) }[
    platform as string
  ] ?? join(place, PROGRAM);
/** `app`: the folder that it was made in. */
export async function install(app: string, installer: string): Promise<void> {
  if (platform === 'win32') await Bun.$`${installer} /S`.quiet();
  else if (platform === 'darwin') {
    await Bun.$`mkdir -p ${apps}`;
    await Bun.$`rm -rf ${place}`;
    await Bun.$`ditto ${join(app, `${NAME}.app`)} ${place}`;
  } else await Bun.$`${[...root, 'apt-get']} install -y --allow-downgrades ${installer}`.quiet();
}
export async function uninstall(): Promise<void> {
  if (platform === 'win32') await Bun.$`${join(place, 'uninstall.exe')} /S _?=${place}`.quiet();
  else if (platform === 'darwin') await Bun.$`rm -rf ${place}`;
  else await Bun.$`${[...root, 'apt-get']} remove -y ${ID}`.quiet();
}
/** The version. */
export const installed = async (): Promise<string> => {
  const home = platform === 'darwin' ? join(place, 'Contents/Resources') : place;
  const { version } = (await Bun.file(join(home, 'okeru.json')).json()) as { version: string };
  return version;
};
/** Whoever uses the computer of the CI is asked for no password. Everybody else is, and that is the only thing not tried here. */
const RULE = '/etc/polkit-1/rules.d/49-okeru-test.rules';
/** Whether only an administrator can put in a newer version. */
export const asksForPassword = platform === 'linux' && root.length > 0;
if (asksForPassword) {
  // polkit knows no arrow functions
  const rule = `polkit.addRule(function (action) { if (action.id === 'org.freedesktop.policykit.exec') return polkit.Result.YES; });`;
  await Bun.$`echo ${rule} | sudo tee ${RULE}`.quiet();
}
export async function end(): Promise<void> {
  await uninstall();
  if (asksForPassword) await Bun.$`sudo rm -f ${RULE}`;
}
