/** 試験用のアプリと、それを配るサーバー。フォルダを差し替えると、新しい版を出したことになる。 */
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer, type IncomingHttpHeaders } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { extname, join } from 'node:path';
import { crc32, deflateSync } from 'node:zlib';

import { finish, type FinishOptions } from '../src/finish';

const TYPES: Record<string, string> = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.png': 'image/png',
  '.wav': 'audio/wav',
  // これでないと、instantiateStreaming が受け取らない
  '.wasm': 'application/wasm',
  '.webmanifest': 'application/manifest+json',
};

type Call = { method: string; path: string; body: string; headers: IncomingHttpHeaders };
type Reply = {
  status?: number;
  body: string;
  /** これが済むまで、ヘッダーだけを送って本文を待たせる */
  until?: Promise<unknown>;
  headers?: Record<string, string>;
};

export type Site = {
  url: string;
  /** 今配っているフォルダ。undefined なら、つながらない */
  folder: string | undefined;
  /** 来たリクエストのパス */
  asked: string[];
  /** ファイルがあっても 404 を返すパス */
  missing: string[];
  /** どのファイルにも付けるヘッダー */
  headers: Record<string, string>;
  /** ファイルに無いパスへの答え */
  server: (path: string) => string | { body: string; headers: Record<string, string> } | undefined;
  /** API の答え。undefined なら、ほかと同じに扱う */
  api: (call: Call) => Reply | undefined | Promise<Reply | undefined>;
  close: () => void;
};

/** `base` は、フォルダを置く場所（既定は /） */
export async function serve(folder: string, base = '/'): Promise<Site> {
  const site: Site = {
    url: '',
    folder,
    asked: [],
    missing: [],
    headers: {},
    server: () => undefined,
    api: () => undefined,
    close: () => {},
  };
  const http = createServer((request, response) => {
    void (async () => {
      const path = decodeURIComponent((request.url ?? '/').split('?')[0] ?? '/');
      if (site.folder === undefined) {
        request.socket.destroy();
        return;
      }
      site.asked.push(path);
      const sent = (await request.toArray()) as Buffer[];
      const { method = 'GET' } = request;
      const reply = await site.api({
        method,
        path,
        headers: request.headers,
        body: Buffer.concat(sent).toString(),
      });
      if (reply !== undefined) {
        response.writeHead(reply.status ?? 200, reply.headers);
        if (reply.until !== undefined) {
          response.flushHeaders();
          await reply.until;
        }
        response.end(reply.body);
        return;
      }
      const inside = path.startsWith(base) ? path.slice(base.length - 1) : '/not-here';
      const made = site.server(path);
      if (made !== undefined) {
        const { body, headers } = typeof made === 'string' ? { body: made, headers: {} } : made;
        response.writeHead(200, { 'content-type': 'text/html', ...headers }).end(body);
        return;
      }
      const names = site.missing.includes(path)
        ? []
        : [inside, `${inside}index.html`, `${inside}.html`];
      // oxlint-disable-next-line no-restricted-syntax -- 名前を順に試し、見つかったところで止める
      for (const file of names) {
        try {
          const body = await readFile(join(site.folder, file));
          response
            .writeHead(200, {
              'content-type': TYPES[extname(file)] ?? 'text/plain',
              ...site.headers,
            })
            .end(body);
          return;
        } catch {
          // 次の名前を試す
        }
      }
      response.writeHead(404).end('not found');
    })();
  });
  await new Promise<void>((resolve) => {
    http.listen(0, '127.0.0.1', resolve);
  });
  site.url = `http://localhost:${String((http.address() as AddressInfo).port)}/`;
  site.close = () => {
    http.closeAllConnections();
    http.close();
  };
  return site;
}

const chunk = (name: string, data: Uint8Array): Buffer => {
  const body = Buffer.concat([Buffer.from(name), data]);
  const around = Buffer.alloc(8);
  around.writeUInt32BE(data.length, 0);
  around.writeUInt32BE(crc32(body), 4);
  return Buffer.concat([around.subarray(0, 4), body, around.subarray(4)]);
};

/** 1 色で塗った PNG */
export function png(size: number): Uint8Array {
  const head = Buffer.alloc(13);
  head.writeUInt32BE(size, 0);
  head.writeUInt32BE(size, 4);
  // 8 ビットの灰色
  head.set([8, 0, 0, 0, 0], 8);
  const rows = Buffer.alloc((size + 1) * size, 0x80);
  Array.from({ length: size }, (_, y) => y * (size + 1)).forEach((at) => {
    rows[at] = 0;
  });
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', head),
    chunk('IDAT', deflateSync(rows)),
    chunk('IEND', new Uint8Array()),
  ]);
}

export const manifest = {
  name: 'Test',
  start_url: './',
  display: 'standalone',
  icons: [
    { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
    { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
  ],
} as const;

const page = await Bun.build({
  entrypoints: [join(import.meta.dir, '../src/page.ts')],
  target: 'browser',
});
const pageSource = await page.outputs[0]?.text();

/** `version` の版のアプリを書き出す。あとから読む部品の名前には版が入り、app.js の名前には入らない */
export async function build(version: string, options: FinishOptions = {}): Promise<string> {
  const folder = await mkdtemp(join(tmpdir(), `okeru-${version}-`));
  await rm(folder, { recursive: true, force: true });
  await mkdir(join(folder, 'about'), { recursive: true });
  const files: Record<string, string | Uint8Array> = {
    'index.html': `<!doctype html><html><head><title>${version}</title></head><body><h1>${version}</h1><input><script type="module" src="/app.js"></script></body></html>`,
    'about/index.html': `<!doctype html><html><head></head><body><h1>about ${version}</h1><script type="module" src="/app.js"></script></body></html>`,
    'page.js': pageSource ?? '',
    'app.js': `import * as okeru from './page.js';
window.okeru = okeru;
window.pwa = okeru.startPwa();
window.version = '${version}';
window.late = async () => (await import('./late-${version}.js')).text;
window.plain = async () => (await import('./plain.js')).text;`,
    [`late-${version}.js`]: `export const text = 'late ${version}';`,
    'plain.js': `export const text = 'plain ${version}';`,
    'same.txt': 'the same in every version',
    'icon-192.png': png(192),
    'icon-512.png': png(512),
  };
  await Promise.all(
    Object.entries(files).map(([name, body]) => writeFile(join(folder, name), body)),
  );
  await finish(folder, { manifest, offline: 'index.html', ...options });
  return folder;
}

/** startPwa() に渡すものを変えたアプリ */
export const withOptions = async (name: string, options: string): Promise<string> => {
  const folder = await build(name);
  const file = join(folder, 'app.js');
  const code = await readFile(file, 'utf8');
  await writeFile(file, code.replace('startPwa()', `startPwa(${options})`));
  await finish(folder, { manifest, offline: 'index.html' });
  return folder;
};
