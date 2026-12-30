import { write, type Handle } from './file';

/** Says that it is there, and closes when it is told to. */
export async function swapped(handle: Handle): Promise<void> {
  const file = await handle.getFile();
  await file.text();
  await write(handle, JSON.stringify({ next: 'end' }));
  const timer = setInterval(() => {
    void (async () => {
      const now = await handle.getFile();
      if ((await now.text()) !== 'close') return;
      clearInterval(timer);
      window.close();
    })();
  }, 100);
}
