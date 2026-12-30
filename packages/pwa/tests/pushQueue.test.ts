import { expect, test } from 'bun:test';

import { createPush, type PushDevice, type PushQueue, type WaitingNotice } from '../src/push';
import { makeKey } from '../src/push/key';

const SITE = 'https://app.example.com';
const endpoint = `okeru-window:${'a'.repeat(43)}`;
const other = `okeru-window:${'b'.repeat(43)}`;
const key = await makeKey();

const post = (body: unknown, method: 'POST' | 'DELETE' = 'POST'): Request =>
  new Request(`${SITE}/okeru-push`, {
    method,
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
type Come = { id: string; notice: Record<string, unknown> }[];
async function come(asked: Promise<Response>): Promise<Come> {
  const answer = await asked;
  return (await answer.json()) as Come;
}

/** ウィンドウを登録したサーバー */
async function signedUp(queue?: PushQueue) {
  const devices: PushDevice[] = [];
  const push = createPush({
    key,
    site: SITE,
    save: (device) => devices.push(device),
    ...(queue === undefined ? {} : { queue }),
  });
  const answer = await push.answer(post({ endpoint }));
  expect(answer.status).toBe(204);
  return { push, devices };
}

test('a window gets what was sent, until it says that it has it', async () => {
  const { push, devices } = await signedUp();
  const { sent } = await push.send(devices, {
    title: 'Hello',
    open: '/inbox?a=b#c',
    image: '/photo.jpg',
    buttons: [{ title: 'Elsewhere', open: 'https://example.org/x' }],
  });
  expect(sent).toBe(1);
  const [first] = await come(push.answer(post({ endpoint, got: [] })));
  // The pages are in the window, and the pictures on the server
  expect(first?.notice).toEqual({
    title: 'Hello',
    open: '/inbox?a=b#c',
    image: `${SITE}/photo.jpg`,
    buttons: [{ title: 'Elsewhere', open: '/' }],
  });
  // The answer may have been lost on its way
  expect(await come(push.answer(post({ endpoint, got: [] })))).toHaveLength(1);
  await push.send(devices, { title: 'Second' });
  const next = await come(push.answer(post({ endpoint, got: [first?.id] })));
  expect(next.map(({ notice }) => notice['title'])).toEqual(['Second']);
});

test('a question is held until there is something', async () => {
  const { push, devices } = await signedUp();
  const asked = come(push.answer(post({ endpoint, got: [] })));
  await Bun.sleep(50);
  await push.send(devices, { title: 'Now' });
  expect(await asked).toHaveLength(1);
});

test('nobody gets what is for another window, or what is no window', async () => {
  const { push, devices } = await signedUp();
  await push.send(devices, { title: 'Secret' });
  const control = new AbortController();
  control.abort();
  const elsewhere = new Request(post({ endpoint: other, got: [] }), { signal: control.signal });
  expect(await come(push.answer(elsewhere))).toEqual([]);
  const wrong = await push.answer(post({ endpoint: 'https://127.0.0.1/', got: [] }));
  expect(wrong.status).toBe(400);
});

test('a queue of its own keeps them, and what is too old is let go', async () => {
  const kept: WaitingNotice[] = [];
  const queue: PushQueue = {
    add: (notice) => kept.push(notice),
    all: (at) => Promise.resolve(kept.filter((one) => one.endpoint === at)),
    remove(ids) {
      kept.splice(0, kept.length, ...kept.filter(({ id }) => !ids.includes(id)));
    },
  };
  const { push, devices } = await signedUp(queue);
  await push.send(devices, { title: 'New' });
  kept.unshift({ id: 'old', endpoint, text: JSON.stringify({ until: 1, notice: {} }) });
  expect(await come(push.answer(post({ endpoint, got: [] })))).toHaveLength(1);
  expect(kept).toHaveLength(1);
  await push.answer(post({ endpoint }, 'DELETE'));
  expect(kept).toEqual([]);
});
