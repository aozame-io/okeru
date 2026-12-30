/** Vite の開発サーバーが、サーバーの無いアプリの代わりに答える所と、鍵を作るコマンド */
import { afterEach, beforeEach, expect, test } from 'bun:test';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { answerDev, sendDev, writeKey } from '../src/dev/push';
import { toText } from '../src/push/bytes';

let root = '';
beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'okeru-push-'));
});
const real = globalThis.fetch;
afterEach(async () => {
  globalThis.fetch = real;
  await rm(root, { recursive: true, force: true });
});
/** フックの中で動くと、git がこのリポジトリを指す環境変数を渡してくる。外さないと、こちらを書き換える */
const git = async (...words: readonly string[]): Promise<void> => {
  await Bun.$`git ${words}`.cwd(root).env({
    ...process.env,
    GIT_DIR: undefined,
    GIT_WORK_TREE: undefined,
    GIT_INDEX_FILE: undefined,
  });
};
const textOf = (name: string): Promise<string> => readFile(join(root, name), 'utf8');

test('鍵を git に入らない所へ書き、2 回目は変えない', async () => {
  await git('init', '--quiet');
  await writeFile(join(root, '.gitignore'), 'dist');
  expect(await writeKey(root)).toContain('.env.local is in .gitignore now');
  expect(await textOf('.gitignore')).toBe('dist\n.env.local\n');
  const kept = await textOf('.env.local');
  expect(kept).toMatch(/^OKERU_PUSH_KEY=[\w-]{87}\.[\w-]{43}\n$/u);
  expect(await writeKey(root)).toContain('there is a key already');
  expect(await textOf('.env.local')).toBe(kept);
});

test('秘密を置くファイルがもうあれば、その終わりに足す。git に入っているものには書かない', async () => {
  await git('init', '--quiet');
  await writeFile(join(root, '.env'), 'PUBLIC=1\n');
  await writeFile(join(root, '.dev.vars'), 'SECRET=1');
  await writeFile(join(root, '.gitignore'), '.dev.vars\n');
  await git('add', '.env');
  await writeKey(root);
  expect(await textOf('.dev.vars')).toStartWith('SECRET=1\nOKERU_PUSH_KEY=');
  await rm(join(root, '.dev.vars'));
  await writeKey(root);
  expect(await textOf('.env')).toBe('PUBLIC=1\n');
  expect(await textOf('.env.local')).toStartWith('OKERU_PUSH_KEY=');
});

test('ページが宛先を渡すと覚えて、okeru push がそこへ送る。無くなった宛先は忘れる', async () => {
  const http = createServer((request, response) => {
    void (async () => {
      // Vite は、ファイルの無いアドレスを最初のページに書き換えてから渡す
      const answer = await answerDev(
        root,
        Object.assign(request, { originalUrl: request.url, url: '/index.html' }),
      );
      response.writeHead(answer?.status ?? 404);
      response.end(await answer?.text());
    })();
  });
  await new Promise<void>((resolve) => {
    http.listen(0, resolve);
  });
  try {
    const { port } = http.address() as AddressInfo;
    const site = `http://localhost:${String(port)}`;
    const statusOf = async (path: string, init?: RequestInit): Promise<number> => {
      const { status } = await fetch(site + path, init);
      return status;
    };
    const keyNow = async (): Promise<unknown> => {
      const answer = await fetch(`${site}/okeru-push`);
      return answer.json();
    };
    expect(await statusOf('/other')).toBe(404);
    await expect(sendDev(root, 'a')).rejects.toThrow('startPush()');

    const first = await keyNow();
    expect(first).toHaveProperty('key');
    expect(await keyNow()).toEqual(first);
    // .env に書くと、Vite が始め直す
    expect(await Bun.file(join(root, '.env.local')).exists()).toBe(false);
    const pair = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, [
      'deriveBits',
    ]);
    const device = {
      endpoint: 'https://fcm.googleapis.com/fcm/send/a',
      keys: {
        p256dh: toText(new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey))),
        auth: toText(crypto.getRandomValues(new Uint8Array(16))),
      },
    };
    const post = {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(device),
    };
    expect(await statusOf('/okeru-push', post)).toBe(204);
    expect(await statusOf('/okeru-push', post)).toBe(204);

    let status = 201;
    const came: string[] = [];
    globalThis.fetch = Object.assign(
      (given: string | URL | Request) => {
        came.push(new Request(given).url);
        return Promise.resolve(new Response(null, { status }));
      },
      { preconnect: real.preconnect },
    );
    expect(await sendDev(root, '届いた？', '/inbox')).toBe('okeru: sent to 1 of 1');
    expect(came).toEqual([device.endpoint]);
    status = 410;
    await expect(sendDev(root, 'a')).rejects.toThrow('gone');
    await expect(sendDev(root, 'a')).rejects.toThrow('startPush()');
  } finally {
    http.close();
  }
});

test('デスクトップアプリのウィンドウには、次に聞かれたときに渡す', async () => {
  const endpoint = `okeru-window:${'a'.repeat(43)}`;
  const ask = (said: object): Promise<Response | undefined> =>
    answerDev(root, {
      url: '/okeru-push',
      method: 'POST',
      headers: { host: 'localhost:5173', 'content-type': 'application/json' },
      async *[Symbol.asyncIterator]() {
        yield await Promise.resolve(Buffer.from(JSON.stringify(said)));
      },
    });
  const signedUp = await ask({ endpoint });
  expect(signedUp?.status).toBe(204);
  expect(await sendDev(root, 'Hello')).toContain('sent to 1 of 1');
  const answer = await ask({ endpoint, got: [] });
  expect(await answer?.json()).toMatchObject([{ notice: { title: 'Hello' } }]);
});
