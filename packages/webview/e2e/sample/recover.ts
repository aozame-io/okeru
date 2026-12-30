/** The page is crashed and made to hang (../recover.ts). Each time it is loaded, it writes down which one it is and why it is there. */
import { whyReloaded } from '../../src/inPage';
import { write, type Handle } from './file';

export async function recover(handle: Handle): Promise<void> {
  const load = crypto.randomUUID();
  // JSON has no other word for nothing
  const why = (await whyReloaded()) ?? null;
  const again = (await whyReloaded()) ?? null;
  /** `said`: what came of the last thing that it was told to do. */
  const tell = (said: unknown): Promise<void> =>
    write(handle, JSON.stringify({ load, why, isSame: why === again, said }));
  await tell(null);
  /** What it is told is written into the file: how long to hang, in milliseconds, or to ask. */
  const listen = async (): Promise<void> => {
    const file = await handle.getFile();
    const text = await file.text();
    const [what, long] = text.split(' ');
    if (what === 'ask') {
      // oxlint-disable-next-line no-alert -- 答えを待つ間は、固まったことにしない
      await tell(confirm('Yes?'));
    } else if (what === 'hang') {
      await write(handle, 'hangs');
      const end = performance.now() + Number(long);
      // oxlint-disable-next-line no-restricted-syntax -- わざと画面を止める
      while (performance.now() < end) {}
      await tell('went on');
    } else if (what === 'speak') {
      document.documentElement.lang = long ?? '';
      await tell('speaks');
    } else if (what === 'keep') {
      addEventListener('beforeunload', (event) => {
        event.preventDefault();
      });
      await tell('keeps');
    } else if (what === 'reload') {
      location.reload();
      return;
    }
    setTimeout(() => void listen(), 100);
  };
  await listen();
}
