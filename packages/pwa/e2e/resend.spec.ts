import { expect, test, type Page } from '@playwright/test';

import { controlled } from './page';
import { build, serve, type Site } from './site';

type Got = { body: string; key: string | undefined };
let site: Site;
let got: Got[];
let status: number;

test.beforeEach(async ({ page }) => {
  site = await serve(await build('v1', { resend: ['/api/messages'] }));
  got = [];
  status = 200;
  site.api = ({ method, path, body, headers }) => {
    if (method === 'GET' || !path.startsWith('/api/')) return undefined;
    got.push({ body, key: headers['idempotency-key'] as string | undefined });
    return { status, body: 'ok' };
  };
  await page.goto(site.url);
  await controlled(page);
});
test.afterEach(() => {
  site.close();
});

const send = (page: Page, body: string, path = '/api/messages'): Promise<number> =>
  page.evaluate(
    async ([url, text]) => {
      try {
        const answer = await fetch(url, { method: 'POST', body: text });
        return answer.status;
      } catch {
        return 0;
      }
    },
    [path, body] as const,
  );
const waiting = (page: Page): Promise<(number | string)[]> =>
  page.evaluate(() =>
    okeru
      .outbox()
      .get()
      .map(({ stopped }) => stopped ?? 'waits'),
  );

test('つながらずに送ったものは残り、つながったら順に 1 回ずつ届く', async ({ page }) => {
  const { folder } = site;
  expect(await send(page, '0')).toBe(200);
  site.folder = undefined;
  expect(await send(page, 'ほか', '/api/other')).toBe(0);
  expect(await send(page, '1')).toBe(202);
  expect(await send(page, '2')).toBe(202);
  await expect.poll(() => waiting(page)).toEqual(['waits', 'waits']);
  const read = await page.evaluate(async () => {
    const box = okeru.outbox();
    const answer = await box.read(box.get()[0]?.id ?? '');
    return answer?.text();
  });
  expect(read).toBe('1');
  // 画面を開き直しても残っている
  await page.reload();
  await expect.poll(() => waiting(page)).toEqual(['waits', 'waits']);
  site.folder = folder;
  // 待っているものより先には届かない
  expect(await send(page, '3')).toBe(200);
  await expect.poll(() => waiting(page)).toEqual([]);
  expect(got.map(({ body }) => body)).toEqual(['0', '1', '2', '3']);
  expect(new Set(got.map(({ key }) => key)).size).toBe(4);
});

test('サーバーが断ったものは残して知らせ、送り直すか捨てるかを選べる', async ({ page }) => {
  const { folder } = site;
  site.folder = undefined;
  await send(page, '1');
  await send(page, '2');
  site.folder = folder;
  status = 422;
  await page.evaluate(() => okeru.outbox().send());
  await expect.poll(() => waiting(page)).toEqual([422, 422]);
  // 断られたものは、勝手には送り直さない
  const before = got.length;
  await page.evaluate(() => okeru.outbox().send());
  status = 200;
  await page.evaluate(() => {
    const box = okeru.outbox();
    return box.drop(box.get()[1]?.id ?? '');
  });
  await expect.poll(() => waiting(page)).toEqual([422]);
  expect(got.length).toBe(before);
  await page.evaluate(() => {
    const box = okeru.outbox();
    return box.send(box.get()[0]?.id);
  });
  await expect.poll(() => waiting(page)).toEqual([]);
  expect(got.at(-1)?.body).toBe('1');
});

test('ログインが切れていたら、捨てずに待つ', async ({ page }) => {
  const { folder } = site;
  site.folder = undefined;
  await send(page, '1');
  site.folder = folder;
  status = 401;
  await page.evaluate(() => okeru.outbox().send());
  await expect.poll(() => got.length).toBeGreaterThan(0);
  await expect.poll(() => waiting(page)).toEqual(['waits']);
  status = 200;
  await page.reload();
  await expect.poll(() => waiting(page)).toEqual([]);
});

test('forget() で、残した返事も送り待ちも消える', async ({ page }) => {
  site.folder = undefined;
  await send(page, '1');
  await expect.poll(() => waiting(page)).toEqual(['waits']);
  await page.evaluate(() => pwa.forget());
  await expect.poll(() => waiting(page)).toEqual([]);
  expect(
    await page.evaluate(async () => {
      const names = await caches.keys();
      return names.filter((name) => name.includes(':data:'));
    }),
  ).toEqual([]);
});

test('読めない送り待ちが混ざっていても、ほかのものは届く', async ({ page }) => {
  const { folder } = site;
  site.folder = undefined;
  expect(await send(page, '1')).toBe(202);
  await page.evaluate(async () => {
    const { scope } = await navigator.serviceWorker.ready;
    const store = await caches.open(`okeru:${scope}:data:resend`);
    const wrong = ['{', '{}', '{"url":1,"method":"POST","since":1}'];
    await Promise.all(
      wrong.map((text, at) =>
        store.put(
          new URL(`__okeru/waiting/wrong-${String(at)}`, scope),
          new Response('', { headers: { 'okeru-waiting': text } }),
        ),
      ),
    );
  });
  await page.reload();
  await expect.poll(() => waiting(page)).toEqual(['waits']);
  site.folder = folder;
  expect(await send(page, '2')).toBe(200);
  await expect.poll(() => waiting(page)).toEqual([]);
  expect(got.map(({ body }) => body)).toEqual(['1', '2']);
});

/** 送り待ちの 1 つ目が届いたところで、答えを止める */
function holdAnswer(): { come: Promise<unknown>; answer: (as: number) => void } {
  const come = Promise.withResolvers<true>();
  const held = Promise.withResolvers<number>();
  site.api = async ({ method, path, body }) => {
    if (method === 'GET' || !path.startsWith('/api/')) return undefined;
    got.push({ body, key: undefined });
    come.resolve(true);
    return { status: await held.promise, body: 'ok' };
  };
  return { come: come.promise, answer: held.resolve };
}

test('送っている途中で捨てたものは、サーバーが断っても戻ってこない', async ({ page }) => {
  const { folder } = site;
  site.folder = undefined;
  expect(await send(page, '1')).toBe(202);
  await expect.poll(() => waiting(page)).toEqual(['waits']);
  const { come, answer } = holdAnswer();
  site.folder = folder;
  const sent = page.evaluate(() => okeru.outbox().send());
  await come;
  await page.evaluate(() => {
    const box = okeru.outbox();
    return box.drop(box.get()[0]?.id ?? '');
  });
  answer(422);
  await sent;
  await page.reload();
  await controlled(page);
  // もう 1 つ送り待ちにして、読み終わったのを確かめる
  site.folder = undefined;
  expect(await send(page, '2')).toBe(202);
  await expect.poll(() => waiting(page)).toEqual(['waits']);
});

test('前のものを待つ間に取り消した送信は、あとで届かない', async ({ page, browserName }) => {
  // Chromium は、ページが取り消したことをサービスワーカーに教えない（159 で確認）。ガイドの「送信するタイミング」に書いてある
  test.skip(browserName === 'chromium');
  const { folder } = site;
  site.folder = undefined;
  expect(await send(page, '1')).toBe(202);
  await expect.poll(() => waiting(page)).toEqual(['waits']);
  const { come, answer } = holdAnswer();
  site.folder = folder;
  const why = page.evaluate(async () => {
    const stop = new AbortController();
    Object.assign(globalThis, { stop });
    try {
      await fetch('/api/messages', { method: 'POST', body: '取り消す', signal: stop.signal });
      return 'sent';
    } catch (error) {
      return error instanceof Error ? error.name : '';
    }
  });
  await come;
  await page.evaluate(() => {
    (globalThis as unknown as { stop: AbortController }).stop.abort();
  });
  expect(await why).toBe('AbortError');
  answer(503);
  // 次の送信は、取り消したものの番が終わってから残る
  expect(await send(page, '2')).toBe(202);
  await expect
    .poll(() =>
      page.evaluate(() => {
        const box = okeru.outbox();
        return Promise.all(
          box.get().map(async ({ id }) => {
            const one = await box.read(id);
            return one?.text();
          }),
        );
      }),
    )
    .toEqual(['1', '2']);
});
