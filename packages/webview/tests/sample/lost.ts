import { write, type Handle } from './file';

const pause = (long: number): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, long);
  });
const ROUNDS = 40;
/** Opens windows while it asks for things, and says which of these were lost. */
export async function lost(handle: Handle): Promise<void> {
  const file = await handle.getFile();
  const how = await file.text();
  const failed: string[] = [];
  let count = 0;
  const one = async (late: number): Promise<void> => {
    await pause(late);
    count += 1;
    const from = performance.now();
    try {
      await fetch(`/lost-${String(count)}`, { method: 'POST', body: 'x' });
    } catch (error) {
      failed.push(`${String(late)}: ${String(error)} after ${String(performance.now() - from)}`);
    }
  };
  const open = async (): Promise<void> => {
    await pause(20);
    if (how === 'open') window.open('./index.html#child');
    if (how === 'link') {
      const link = document.createElement('a');
      link.href = './index.html#child';
      link.target = '_blank';
      link.click();
    }
  };
  const round = async (left: number): Promise<void> => {
    if (left === 0) return;
    await Promise.all([open(), ...Array.from({ length: 16 }, (_, at) => one(at * 3))]);
    await pause(900);
    await round(left - 1);
  };
  await round(ROUNDS);
  await write(handle, JSON.stringify({ how, count, failed, next: 'end' }));
}
