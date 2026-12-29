import {
  hideWindow,
  isInWindow,
  opensAtLogin,
  setMenu,
  setOpensAtLogin,
  setShortcuts,
  setTray,
  showWindow,
  watchSystemLoad,
  type MenuLine,
  type Tray,
} from '../../src/inPage';
import { write, type Handle } from './file';

async function refusal(task: () => Promise<unknown>): Promise<unknown> {
  try {
    return await task();
  } catch (error) {
    return error instanceof Error ? error.name : error;
  }
}

const pause = (long: number): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, long);
  });

/** Has menus, the tray, keys that work everywhere and an entry at the login, each when ../menus.ts is ready for it. */
export async function withMenus(handle: Handle): Promise<void> {
  const done: Record<string, unknown> = { inWindow: isInWindow() };
  const chosen = new Map<string, () => void>();
  /** What a click on it does. */
  const choose = (name: string) => () => chosen.get(name)?.();
  const step = async (name: string, first?: () => Promise<unknown>): Promise<void> => {
    const { promise, resolve } = Promise.withResolvers<string>();
    chosen.set(name, () => resolve(document.visibilityState));
    await first?.();
    await write(handle, JSON.stringify({ ...done, next: name }));
    done[name] = await promise;
  };
  const things: MenuLine = {
    label: 'Things',
    items: [
      { label: 'By hand', onClick: choose('byHand') },
      { label: 'All', role: 'selectAll' },
      { label: 'By key', key: 'CmdOrCtrl+J', onClick: choose('byKey') },
      { role: 'separator' },
      { label: 'Marked', checked: true },
      { label: 'Off', disabled: true },
      { label: 'More', items: [{ role: 'copy' }] },
    ],
  };
  const tray: Tray = {
    tooltip: 'The sample',
    staysOpen: true,
    onClick: choose('onTray'),
    items: [
      { label: 'Show', onClick: choose('inTray') },
      { role: 'separator' },
      { label: 'Leave', role: 'quit' },
    ],
  };
  await setMenu([things]);
  // The one that comes later takes the place of the one before, with another menu and without one
  await setTray({ tooltip: 'At first', items: [{ label: 'Show', onClick: choose('nothing') }] });
  await setTray({ tooltip: 'Without a menu' });
  await setTray({ tooltip: 'Short', items: [{ label: 'Leave', role: 'quit' }] });
  await setTray(tray);
  done['refused'] = await setShortcuts({
    'CmdOrCtrl+Shift+9': choose('everywhere'),
    'CmdOrCtrl+Nothing': choose('nothing'),
  });
  await step('byHand');
  const { promise: selected, resolve } = Promise.withResolvers<string>();
  document.addEventListener('selectionchange', () => {
    const text = String(getSelection());
    if (text !== '') resolve(text);
  });
  document.body.replaceChildren('all of it');
  await write(handle, JSON.stringify({ ...done, next: 'bySystem' }));
  done['bySystem'] = await selected;
  await step('byKey');
  let told = 0;
  const { promise: first, resolve: hasTold } = Promise.withResolvers<boolean>();
  const end = watchSystemLoad(
    () => {
      told += 1;
      hasTold(true);
    },
    { every: 1000 },
  );
  done['isWatched'] = await first;
  await step('everywhere', async () => {
    await hideWindow();
    // One may still be on its way
    await pause(1500);
    const before = told;
    await pause(3000);
    done['restsWhileHidden'] = told === before;
    end();
  });
  await step('inTray');
  await showWindow();
  const click = (): void => chosen.get('login')?.();
  addEventListener('keydown', click);
  await step('login', async () => {
    done['atFirst'] = await opensAtLogin();
    await setOpensAtLogin(true, { hidden: true });
    done['wanted'] = await opensAtLogin();
  });
  await setOpensAtLogin(false);
  done['atLast'] = await opensAtLogin();
  // The person closes the window, and the app goes on
  chosen.set('inTray', choose('onTray'));
  await step('onTray');
  await write(handle, JSON.stringify({ ...done, next: 'leave' }));
}

/** Of an app that did not say that it uses them. */
export async function withoutMenus(handle: Handle): Promise<void> {
  const done = {
    menu: await refusal(() => setMenu([{ label: 'Things', items: [{ role: 'copy' }] }])),
    tray: await refusal(() => setTray({ tooltip: 'The sample' })),
    keys: await refusal(() => setShortcuts({ 'CmdOrCtrl+Shift+9': () => undefined })),
    login: await refusal(() => setOpensAtLogin(true)),
    hide: await refusal(hideWindow),
    watch: await refusal(async () => watchSystemLoad(() => undefined)),
    shown: document.visibilityState,
  };
  await write(handle, JSON.stringify({ ...done, next: 'end' }));
}
