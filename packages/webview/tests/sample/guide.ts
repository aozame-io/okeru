import { askToPaste, mayPaste } from '../../src/inPage';
import { write, type Handle } from './file';

const Bun_sleep = (time: number): Promise<unknown> =>
  new Promise((resolve) => {
    setTimeout(resolve, time);
  });
async function allowed(): Promise<void> {
  if (await mayPaste()) return;
  await new Promise((resolve) => {
    setTimeout(resolve, 200);
  });
  await allowed();
}

/** Asks for the permission, and says when it is there. ../guide.ts gives it. */
export async function guided(handle: Handle): Promise<void> {
  const asked = await askToPaste({
    color: '#0b57d0',
    text: '選んだ文を、使っているアプリに貼り付けるために使います。',
  });
  await write(handle, JSON.stringify({ asked, next: 'settings' }));
  await allowed();
  // oxlint-disable-next-line no-restricted-syntax -- 調べ用
  for (let turn = 0; turn < 40; turn += 1) {
    // oxlint-disable-next-line no-await-in-loop -- 調べ用
    await mayPaste();
    // oxlint-disable-next-line no-await-in-loop -- 調べ用
    await Bun_sleep(50);
  }
  await write(handle, JSON.stringify({ asked, may: true, next: 'end' }));
}
