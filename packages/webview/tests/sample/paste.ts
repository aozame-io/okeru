import {
  askToPaste,
  mayPaste,
  openSettings,
  pasteIntoOtherApp,
  setShortcuts,
  showWindow,
} from '../../src/inPage';
import { write, type Handle } from './file';

/** What the person allows in the settings of the system, as `--allow` has it. */
const PAGES = [
  'camera',
  'location',
  'login',
  'microphone',
  'notifications',
  'paste',
  'screen',
  'shortcuts',
] as const;

async function outcome(task: () => Promise<unknown>): Promise<unknown> {
  try {
    return await task();
  } catch (error) {
    return error instanceof Error ? error.name : error;
  }
}

/** Pastes into the app that ../paste.ts has put in front, each time that the key is pressed. */
export async function pastes(handle: Handle): Promise<void> {
  const done: Record<string, unknown> = {};
  let pressed = (): void => undefined;
  const step = async (name: string, task: () => Promise<unknown>): Promise<void> => {
    const { promise, resolve } = Promise.withResolvers<undefined>();
    pressed = () => resolve(undefined);
    await write(handle, JSON.stringify({ ...done, next: name }));
    await promise;
    done[name] = await outcome(task);
  };
  done['keys'] = await setShortcuts({ 'CmdOrCtrl+Shift+9': () => pressed() });
  done['may'] = await mayPaste();
  done['asked'] = await askToPaste();
  // This window is in front, and was not before
  await step('first', () => pasteIntoOtherApp('貼り付け'));
  // It stays behind another app
  await step('behind', () => pasteIntoOtherApp('定型文 1'));
  // Without a text, what is in the clipboard already
  await step('again', async () => {
    await showWindow();
    return pasteIntoOtherApp();
  });
  await step('nobody', () => pasteIntoOtherApp('だれもいない'));
  // One after the other, so that each page can be seen
  await PAGES.reduce(async (before, what) => {
    await before;
    await step(what, () => openSettings(what));
  }, Promise.resolve());
  await write(handle, JSON.stringify({ ...done, next: 'end' }));
}

/** Of an app that did not say that it does. */
export async function pastesNot(handle: Handle): Promise<void> {
  const done = {
    paste: await outcome(() => pasteIntoOtherApp('秘密でない')),
    may: await outcome(mayPaste),
    asked: await outcome(askToPaste),
    settings: await outcome(() => openSettings('paste')),
  };
  await write(handle, JSON.stringify({ ...done, next: 'end' }));
}
