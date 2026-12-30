import { setMenu, setTray, setWhenClosed } from '../../src/inPage';
import { until, write, type Handle } from './file';

/** Stays in the Dock or beside the clock when ../closing.ts closes its window, and goes on once a key is pressed in it again. */
export async function whenClosed(handle: Handle): Promise<void> {
  const step = async (next: string): Promise<void> => {
    const { promise, resolve } = Promise.withResolvers<boolean>();
    addEventListener('keydown', () => resolve(true), { once: true });
    await write(handle, JSON.stringify({ next }));
    await promise;
  };
  await setMenu([{ label: 'Things', items: [{ label: 'Nothing' }] }]);
  // A Mac keeps it from one test to the next
  localStorage.removeItem('child');
  await setWhenClosed('dock');
  await step('dock');
  await write(handle, JSON.stringify({ next: 'icon' }));
  await until(() => (localStorage.getItem('child') === '?from=icon' ? true : undefined));
  await setTray({ tooltip: 'The sample', items: [{ label: 'Leave', role: 'quit' }] });
  await setWhenClosed('tray');
  await step('tray');
  // Nothing would bring the app back, so it stays in the Dock
  await setTray(null);
  await write(handle, JSON.stringify({ next: 'without' }));
}
