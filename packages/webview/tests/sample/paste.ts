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
  'bluetooth',
  'camera',
  'location',
  'login',
  'microphone',
  'network',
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
  // While one is on its way there is no second one
  await step('behind', async () => {
    const both = ['定型文 1', '定型文 1'].map((text) => pasteIntoOtherApp(text));
    const were = await Promise.all(both);
    return were.filter(Boolean).length;
  });
  // Without a text, what is in the clipboard already
  await step('again', async () => {
    await showWindow();
    return pasteIntoOtherApp();
  });
  // The other app is lost on the way, or the clipboard belongs to somebody else
  await step('late', () => pasteIntoOtherApp('途中\u001B[201~'));
  await step('nobody', () => pasteIntoOtherApp('だれも\u001Bいない'));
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
