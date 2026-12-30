import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { expect, test, type Page } from '@playwright/test';

import type { Manifest } from '../../core/src/app/manifest';
import { finish } from '../src/finish';
import type { Received } from '../src/page';
import { controlled } from './page';
import { build, manifest, serve, type Site } from './site';

const sharing: Manifest = {
  ...manifest,
  share_target: {
    action: './about/?from=share',
    method: 'POST',
    enctype: 'multipart/form-data',
    params: {
      title: 'name',
      text: 'words',
      url: 'link',
      files: [{ name: 'pictures', accept: 'image/*' }],
    },
  },
};

let site: Site;
test.beforeEach(async ({ page }) => {
  site = await serve(await build('v1', { manifest: sharing }));
  await page.goto(site.url);
  await controlled(page);
});
test.afterEach(() => {
  site.close();
});

/** ほかのアプリが共有したときと同じ形の POST で、画面を移る */
async function share(
  page: Page,
  fields: Record<string, string>,
  files: string[] = [],
): Promise<void> {
  await page.evaluate(
    ([texts, names]) => {
      const form = document.createElement('form');
      form.method = 'POST';
      form.enctype = 'multipart/form-data';
      form.acceptCharset = 'utf8';
      form.action = '/about/?from=share';
      Object.entries(texts).forEach(([name, value]) => {
        const input = document.createElement('textarea');
        input.name = name;
        input.value = value;
        form.append(input);
      });
      const input = document.createElement('input');
      input.type = 'file';
      input.name = 'pictures';
      input.multiple = true;
      const all = new DataTransfer();
      names.forEach((name) => {
        all.items.add(new File([`なかみ ${name}`], name, { type: 'image/png' }));
      });
      input.files = all.files;
      form.append(input);
      document.body.append(form);
      setTimeout(() => {
        form.submit();
      });
    },
    [fields, files] as const,
  );
  await page.waitForURL('**/about/?from=share');
  await page.waitForFunction(() => 'okeru' in globalThis);
}
type Taken = Omit<Received, 'files' | 'handles'> & { files: string[] };
/** 少しのあいだに受け取ったもの */
const take = (page: Page, fail = false): Promise<Taken[]> =>
  page.evaluate(async (failing) => {
    const all: Taken[] = [];
    const stop = okeru.onReceived(async ({ how, title, text, url, files }) => {
      const read = await Promise.all(
        files.map(async (file) => `${file.name} ${file.type} ${await file.text()}`),
      );
      all.push({ how, title, text, url, files: read });
      if (failing) throw new Error('受け取れなかったことにする');
    });
    await new Promise((resolve) => {
      setTimeout(resolve, 500);
    });
    stop();
    return all;
  }, fail);

test('共有された文字とファイルを、つながらなくても受け取る。2 回は届かない', async ({
  page,
  browserName,
}) => {
  // WebKit の formData() は、ファイルの名前に日本語があるとファイルとして読まない（FetchBodyConsumer.cpp の
  // parseParameters）。Safari には共有を受け取る仕組みがまだ無いので、使う人は困らない
  const first = browserName === 'webkit' ? 'a.png' : 'あ.png';
  site.folder = undefined;
  await share(page, { name: '題', words: '読んで https://example.com/a?b=1', link: '' }, [
    first,
    'b.png',
  ]);
  const wanted: Taken = {
    how: 'shared',
    title: '題',
    text: '読んで https://example.com/a?b=1',
    url: 'https://example.com/a?b=1',
    files: [`${first} image/png なかみ ${first}`, 'b.png image/png なかみ b.png'],
  };
  // 途中で失敗したら、次に開いたときにもう一度届く
  expect(await take(page, true)).toEqual([wanted]);
  await page.reload();
  await page.waitForFunction(() => 'okeru' in globalThis);
  expect(await take(page)).toEqual([wanted]);
  await page.reload();
  await page.waitForFunction(() => 'okeru' in globalThis);
  expect(await take(page)).toEqual([]);
});

test('ファイルの無い共有では空の一覧になり、forget() で消える', async ({ page }) => {
  await share(page, { name: '', words: 'a', link: 'https://example.com/' });
  expect(await take(page)).toEqual([
    { how: 'shared', title: '', text: 'a', url: 'https://example.com/', files: [] },
  ]);
  await page.goto(site.url);
  await share(page, { words: '前の人の' });
  await page.evaluate(() => pwa.forget());
  expect(await take(page)).toEqual([]);
});

test('受け取る関数を呼ばないアプリでは、サーバーに届く', async ({ page }) => {
  const folder = await build('v1');
  await writeFile(join(folder, 'page.js'), '');
  await writeFile(join(folder, 'app.js'), '');
  const { warnings } = await finish(folder, { manifest: sharing, offline: 'index.html' });
  expect(warnings.join('')).toContain('onReceived()');
  const other = await serve(folder);
  try {
    let got = '';
    other.api = ({ method, body }) => {
      if (method !== 'POST') return undefined;
      got = body;
      return { body: '<p>届いた</p>', headers: { 'content-type': 'text/html; charset=utf-8' } };
    };
    await page.goto(other.url);
    await controlled(page);
    await page.evaluate(() => {
      const form = document.createElement('form');
      form.method = 'POST';
      form.action = '/about/?from=share';
      form.innerHTML = '<input name="words" value="hello">';
      document.body.append(form);
      setTimeout(() => {
        form.submit();
      });
    });
    await expect(page.locator('p')).toHaveText('届いた');
    expect(got).toContain('hello');
  } finally {
    other.close();
  }
});

test('開かれたファイルを受け取る。ファイルの無い起動では何も呼ばない', async ({ page }) => {
  // 入れたアプリをファイルから開くことは試験からできないので、ブラウザの窓口のほうを置き換える
  const got = await page.evaluate(async () => {
    let start: ((launch: { files: object[] }) => void) | undefined;
    Object.defineProperty(globalThis, 'launchQueue', {
      configurable: true,
      value: {
        setConsumer: (consumer: typeof start) => {
          start = consumer;
        },
      },
    });
    const all: string[] = [];
    okeru.onReceived(({ how, files, handles }) => {
      all.push(`${how} ${files.map(({ name }) => name).join(',')} ${String(handles.length)}`);
    });
    start?.({ files: [] });
    start?.({
      files: [{ kind: 'file', getFile: () => Promise.resolve(new File(['a'], 'a.txt')) }],
    });
    await new Promise((resolve) => {
      setTimeout(resolve, 300);
    });
    return all;
  });
  expect(got).toEqual(['opened a.txt 1']);
});

test('1 日たっても受け取られなかったものは、届けずに捨てる', async ({ page }) => {
  await share(page, { words: '古い' });
  const left = await page.evaluate(async () => {
    const names = await caches.keys();
    const name = names.find((one) => one.endsWith(':data:received')) ?? '';
    const store = await caches.open(name);
    const [key] = await store.keys();
    const answer = key === undefined ? undefined : await store.match(key);
    if (key === undefined || answer === undefined) return 0;
    await store.delete(key);
    const old = String(Date.now() - 2 * 86_400_000);
    await store.put(key.url.replace(/\d+(-[^/]*)$/u, `${old}$1`), answer);
    const all = await store.keys();
    return all.length;
  });
  expect(left).toBe(1);
  expect(await take(page)).toEqual([]);
});
