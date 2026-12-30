import { describe, expect, test } from 'bun:test';

import { okeru } from '../src/hono';

const LINK =
  '<link rel="manifest" href="/manifest.webmanifest" crossorigin="use-credentials"><script src="/okeru-start.js" defer></script>';
const HTML = { 'content-type': 'text/html; charset=UTF-8' };

/** hono が渡すものの代わり。本物の hono は e2e/apps/hono で動かす */
async function answer(res: Response, path = '/'): Promise<Response> {
  const context = { req: { path }, res };
  await okeru()(context, () => Promise.resolve());
  return context.res;
}
async function textOf(page: string): Promise<string> {
  const given = await answer(new Response(page, { headers: HTML }));
  return given.text();
}

/** 1 バイトずつ届く本文 */
const slowly = (text: string): ReadableStream<Uint8Array> =>
  new ReadableStream({
    start(controller) {
      new TextEncoder().encode(text).forEach((byte) => {
        controller.enqueue(new Uint8Array([byte]));
      });
      controller.close();
    },
  });

describe('hono のミドルウェア', () => {
  test('ページの head に、マニフェストと始めるスクリプトを足す', async () => {
    expect(await textOf('<html><head><title>a</title></head><body>b</body></html>')).toBe(
      `<html><head><title>a</title>${LINK}</head><body>b</body></html>`,
    );
    expect(await textOf('<!doctype html><title>a</title><p>b')).toBe(
      `<!doctype html>${LINK}<title>a</title><p>b`,
    );
  });

  test('マニフェストをつないでいるページは変えない。ワーカーは、ビルドのときと同じかを見る', async () => {
    const own = '<html><head><link rel="manifest" href="/app/a.json"></head><body>桶</body></html>';
    expect(await textOf(own)).toBe(own);
  });

  test('ページの一部・ページでないもの・縮めたもの・本文の無いものは、そのまま通す', async () => {
    const part = '<li>1</li><li>2</li><li>3</li><li>4</li>';
    expect(await textOf(part)).toBe(part);
    const others = [
      new Response('{}', { headers: { 'content-type': 'application/json' } }),
      new Response('<html><head></head>', { headers: { ...HTML, 'content-encoding': 'gzip' } }),
      new Response('<html><head></head>', { headers: { 'content-type': 'text/html; charset=x' } }),
      new Response(null, { status: 304, headers: HTML }),
    ];
    const answers = await Promise.all(others.map((other) => answer(other)));
    expect(answers.map((given, at) => given === others[at])).toEqual([true, true, true, true]);
  });

  test('文字の途中で切れて届いても、こわさない', async () => {
    const page = '<html><head><title>桶😀</title></head><body>水が入る</body></html>';
    const given = await answer(new Response(slowly(page), { headers: HTML }));
    expect(await given.text()).toBe(page.replace('</head>', `${LINK}</head>`));
  });

  test('スクリプトやコメントの中の </head> では、head が終わったと見なさない', async () => {
    const start = '<html><!-- </head> --><head><script>const end = "</head>"</script>';
    const given = await answer(new Response(slowly(`${start}</head><p>b`), { headers: HTML }));
    expect(await given.text()).toBe(`${start}${LINK}</head><p>b`);
  });

  test('head が来たら、続きを待たずに送る。長さと状態も合わせる', async () => {
    let more: (text: string) => void = () => undefined;
    let end = (): void => undefined;
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        more = (text) => {
          controller.enqueue(new TextEncoder().encode(text));
        };
        end = () => {
          controller.close();
        };
      },
    });
    const given = await answer(
      new Response(body, {
        status: 404,
        headers: { ...HTML, 'content-length': '9', 'x-own': '1' },
      }),
    );
    expect(given.status).toBe(404);
    expect(given.headers.get('content-length')).toBeNull();
    expect(given.headers.get('x-own')).toBe('1');
    const reader = given.body?.getReader();
    more('<html><head></head><body>first');
    const first = await reader?.read();
    expect(new TextDecoder().decode(first?.value)).toBe(`<html><head>${LINK}</head><body>first`);
    more('later');
    const second = await reader?.read();
    expect(new TextDecoder().decode(second?.value)).toBe('later');
    end();
  });

  test('始めるスクリプトは、フォルダーに無いときだけ自分で返す', async () => {
    const missing = await answer(new Response('404', { status: 404 }), '/okeru-start.js');
    expect(missing.status).toBe(200);
    expect(missing.headers.get('content-type')).toStartWith('text/javascript');
    expect(await missing.text()).toContain("new URL('sw.js', document.currentScript.src)");
    const there = new Response('ok', { headers: { 'content-type': 'text/javascript' } });
    expect(await answer(there, '/okeru-start.js')).toBe(there);
  });
});
