/** What the page and the window say to each other so that the page can call the helper: the side of the page, as `messages.test.ts`. */
import { afterAll, beforeAll, expect, test } from 'bun:test';

import { asks, beginAsking, endAsking, has, wanted } from './asking';

beforeAll(beginAsking);
afterAll(endAsking);

test('the page speaks with the helper as it is written', async () => {
  const { helper } = await import('../src/page/link');
  const sent = await asks(async () => {
    const control = new AbortController();
    const asking = helper?.call('wait', [1], { signal: control.signal });
    control.abort(new Error('enough'));
    await expect(asking).rejects.toThrow('enough');
  });
  const names = sent.map(({ name }) => name).filter((name) => name !== 'linkopen');
  const known = wanted('linkcall', 'linksend', 'linkmore').map(({ name }) => name);
  expect(names.toSorted()).toEqual(known.toSorted());
});

test('no call waits for ever when one does not come to the window, or its answer not to the page', async () => {
  const { helper } = await import('../src/page/link');
  const waits = helper?.call('wait', []);
  const isTold = expect(waits).rejects.toHaveProperty('name', 'NetworkError');
  await Bun.sleep(5);
  // Any other mistake is of this one call
  has.call = 404;
  await expect(helper?.call('read', [])).rejects.toHaveProperty('name', 'NotFoundError');
  expect(await Promise.race([waits, Bun.sleep(5).then(() => 'waits')])).toBe('waits');
  has.call = 425;
  await expect(helper?.call('write', [])).rejects.toHaveProperty('name', 'NetworkError');
  await isTold;
  has.call = 200;
  const control = new AbortController();
  const next = await asks(async () => {
    const asking = helper?.call('write', [], { signal: control.signal });
    await Bun.sleep(5);
    control.abort(new Error('enough'));
    await expect(asking).rejects.toThrow('enough');
  });
  expect(next[0]?.name).toBe('linkopen');
});
