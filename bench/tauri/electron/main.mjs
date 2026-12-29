// Electron で、Okeru の窓と同じことだけをする: 渡されたファイル 1 つを読み書きする
import { open, readFile, rename } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { setTimeout } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';

import { app, BrowserWindow, ipcMain, net, protocol } from 'electron';

const given = process.argv.at(-1) ?? '';
const privileges = { standard: true, secure: true, supportFetchAPI: true, stream: true };
protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges }]);
ipcMain.handle('launched', () => basename(given));
ipcMain.handle('read', () => readFile(given));
// packages/webview/host/src/files.rs と同じ書き方
ipcMain.handle('write', async (_, /** @type {Uint8Array} */ bytes) => {
  const beside = `${given}.${String(process.pid)}.part`;
  const file = await open(beside, 'w');
  await file.writeFile(bytes);
  await file.sync();
  await file.close();
  // Windows では、run.ts がちょうど読んでいるあいだは置き換えられない
  await rename(beside, given).catch(async () => {
    await setTimeout(20);
    await rename(beside, given);
  });
});
app.on('window-all-closed', () => {
  app.quit();
});
// ここで app.whenReady() を待つと、始まらない
app.once('ready', () => {
  protocol.handle('app', (request) => {
    const { pathname } = new URL(request.url);
    const path = join(import.meta.dirname, 'page', pathname === '/' ? 'index.html' : pathname);
    return net.fetch(pathToFileURL(path).href);
  });
  const window = new BrowserWindow({
    title: 'Bench',
    width: 1280,
    height: 800,
    backgroundColor: '#ffee88',
    webPreferences: { preload: join(import.meta.dirname, 'preload.cjs') },
  });
  void window.loadURL('app://localhost/');
});
