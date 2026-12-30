import { appWindows, openWindow } from '../../src/inPage';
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
  let opened = 0;
  let returned = 0;
  const one = async (late: number): Promise<void> => {
    await pause(late);
    count += 1;
    const from = performance.now();
    const say = (what: string): void => {
      const parts = [from - opened, from - returned, performance.now() - from].map(Math.round);
      failed.push(`${what} ${parts.join('/')}`);
    };
    if (how === 'asks') {
      await appWindows().catch((error: unknown) => say(String(error)));
      return;
    }
    try {
      const answer = await fetch(`/index.html?${String(count)}`, { cache: 'no-store' });
      const text = await answer.text();
      if (!answer.ok || !text.includes('script')) say(String(answer.status));
    } catch (error) {
      say(String(error));
    }
    const again = await fetch(`/index.html?again${String(count)}`, { cache: 'no-store' }).then(
      (answer) => answer.ok,
      () => false,
    );
    if (!again) failed.push('again too');
  };
  const open = async (): Promise<void> => {
    await pause(20);
    opened = performance.now();
    if (how === 'open') window.open('./index.html#child');
    if (how === 'link') {
      const link = document.createElement('a');
      link.href = './index.html#child';
      link.target = '_blank';
      link.click();
    }
    if (how === 'form' || how === 'asks') {
      const form = document.createElement('form');
      form.action = './index.html';
      form.target = '_blank';
      document.body.append(form);
      form.submit();
      form.remove();
    }
    if (how === 'ask') void openWindow('./index.html#child');
    returned = performance.now();
    if (how !== 'none') void one(0);
  };
  const round = async (left: number): Promise<void> => {
    if (left === 0) return;
    await Promise.all([open(), ...Array.from({ length: 40 }, (_, at) => one(at * 1.5 + 10))]);
    await pause(900);
    await round(left - 1);
  };
  if (how === 'answers') {
    const frame = document.createElement('iframe');
    frame.src = './index.html#child';
    document.body.append(frame);
    await pause(1000);
    const inner = frame.contentWindow as (Window & typeof globalThis) | null;
    const told = (got: Window | null | undefined): string =>
      got === null ? 'null' : `${typeof got} ${String(got?.closed)}`;
    const answers = [
      inner?.open('./index.html#child'),
      inner?.open('./index.html#child', '_blank', 'noopener'),
      inner?.open('./index.html#child', '_blank', 'width=300,height=200'),
      inner?.open('https://example.invalid/'),
      window.open('./index.html#child'),
    ];
    const now = answers.map(told);
    await pause(2000);
    failed.push(...now.map((got) => `${got} 0/0/0`), ...answers.map((got) => `${told(got)} 1/0/0`));
  } else await round(ROUNDS);
  await write(handle, JSON.stringify({ how, count, failed, next: 'end' }));
}
