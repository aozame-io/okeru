import { expect, test } from 'bun:test';

import {
  askToPaste,
  mayPaste,
  openSettings,
  pasteIntoOtherApp,
  checkShortcut,
  deviceInfo,
  hasCommand,
  callHelper,
  hideWindow,
  isInWindow,
  openApps,
  opensAtLogin,
  setCommand,
  setMenu,
  setOpensAtLogin,
  setShortcuts,
  setTray,
  showWindow,
  systemInfo,
  systemLoad,
  onSystemLoad,
} from '../src/inPage';
import { isPressed } from '../src/page/keys';

const pressed = (key: string, code: string, ...held: ('alt' | 'ctrl' | 'meta' | 'shift')[]) => ({
  key,
  code,
  altKey: held.includes('alt'),
  ctrlKey: held.includes('ctrl'),
  metaKey: held.includes('meta'),
  shiftKey: held.includes('shift'),
});

test('the keys of a menu are those that are written, and no more', () => {
  expect(isPressed('CmdOrCtrl+N', pressed('n', 'KeyN', 'ctrl'))).toBe(true);
  expect(isPressed('CmdOrCtrl+N', pressed('N', 'KeyN', 'ctrl', 'shift'))).toBe(false);
  expect(isPressed('CmdOrCtrl+N', pressed('n', 'KeyN'))).toBe(false);
  // With Shift, the 9 of a keyboard is another letter
  expect(isPressed('Ctrl+Shift+9', pressed('(', 'Digit9', 'ctrl', 'shift'))).toBe(true);
  expect(isPressed('Alt+Up', pressed('ArrowUp', 'ArrowUp', 'alt'))).toBe(true);
  expect(isPressed('F5', pressed('F5', 'F5'))).toBe(true);
});

test('in a browser the functions of the window do nothing', async () => {
  expect(isInWindow()).toBe(false);
  await setMenu([{ label: 'File' }]);
  await setTray({});
  await setOpensAtLogin(true);
  await setCommand(true);
  await showWindow();
  await hideWindow();
  expect(await opensAtLogin()).toBe(false);
  expect([await mayPaste(), await askToPaste(), await pasteIntoOtherApp()]).toEqual([
    false,
    false,
    false,
  ]);
  expect(await openSettings('camera')).toBe(false);
  expect(await systemInfo()).toBeUndefined();
  expect(await deviceInfo()).toBeUndefined();
  expect(await systemLoad()).toBeUndefined();
  expect(await openApps()).toEqual([]);
  onSystemLoad(() => undefined)();
  expect(await hasCommand()).toBe(false);
  expect(await setShortcuts({ 'Ctrl+K': () => undefined })).toEqual(['Ctrl+K']);
  expect(await checkShortcut('Ctrl+K')).toBe('unusable');
  // Its answer would be missed
  await expect(callHelper('resize')).rejects.toThrow('isInWindow()');
});
