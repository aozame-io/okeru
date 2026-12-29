/** @okeru/webview の設定の動画（settingsWebview.ts）に出す設定ファイルと、それで本当に作ったもの */
import { mkdir, rm, symlink } from 'node:fs/promises';
import { join } from 'node:path';

import type { WindowApps } from './windowApps';

const WEBVIEW = join(import.meta.dir, '../../../webview');

export const PAGE = "page: 'dist',";
export const ID = "id: 'io.example.memo',";
export const ALLOW = "allow: { shortcuts: '' },";
export const INSTALLER = "installer: { maker: 'Example <hello@example.com>', choices: true },";
export const CONFIG = `import { defineConfig } from '@okeru/webview/config';

export default defineConfig({
  webview: {
    ${PAGE}
    ${ID}
    ${ALLOW}
    ${INSTALLER}
  },
});`;
export const MISTAKE = "allow: { shortcut: '' },";

export type Said = { pack: string; installer: string; mistake: string };

/** 動画に出す設定で、本当に作る。動画のコードが古くなったら、ここで落ちる */
export async function make({ folder }: WindowApps): Promise<Said> {
  await mkdir(join(folder, 'node_modules/@okeru'), { recursive: true });
  await symlink(WEBVIEW, join(folder, 'node_modules/@okeru/webview'));
  await Bun.write(join(folder, 'package.json'), '{ "name": "memo", "version": "1.0.0" }');
  const run = async (config: string, ...args: string[]) => {
    await Bun.write(join(folder, 'okeru.config.ts'), config);
    const { exitCode, stdout, stderr } =
      await Bun.$`${process.execPath} ${join(WEBVIEW, 'dist/cli.js')} ${args}`
        .cwd(folder)
        .nothrow()
        .quiet();
    return { exitCode, said: `${stdout.toString()}${stderr.toString()}`.trim() };
  };
  const wrong = await run(CONFIG.replace(ALLOW, MISTAKE));
  if (wrong.exitCode === 0) throw new Error(`まちがった設定で止まらない\n${wrong.said}`);
  // 紹介の動画のコマンドで作ったものを消し、設定ファイルだけで作り直す
  await rm(join(folder, 'native'), { recursive: true });
  await rm(join(folder, 'release'), { recursive: true });
  const pack = await run(CONFIG);
  const installer = await run(CONFIG, 'installer');
  if (pack.exitCode !== 0 || installer.exitCode !== 0)
    throw new Error(`動画の設定で作れない\n${pack.said}\n${installer.said}`);
  return { pack: pack.said, installer: installer.said, mistake: wrong.said };
}
