/** 外から来るデータの確かめ方（docs/DATA.md）。合わないものを受け取らないことと、直し方が分かる文を出すこと */
import { describe, expect, test } from 'bun:test';

import { manifestFrom } from '../../core/src/model/manifest';
import { baseOf } from '../../core/src/model/names';
import { settingsOf } from '../src/build/model/options';
import type { FinishOptions } from '../src/finish';

/** 型の無い JavaScript から来る設定 */
const settings = (options: unknown): ReturnType<typeof settingsOf> =>
  settingsOf(options as FinishOptions);

describe('finish() の設定', () => {
  const cases: [unknown, string][] = [
    [{ needs: '/*.wasm' }, '`needs`: it has to be a list, and is a string'],
    [{ needs: ['/a', '*.js'] }, '`needs[1]`: a file the app needs starts with /'],
    [
      { keep: { '/api/*': 'network' } },
      "`keep['/api/*']`: it is 'network', which is none of network-first, cache-first, stale-while-revalidate",
    ],
    [
      { keep: { '/api/*': { how: 'cache-first', days: '30' } } },
      "`keep['/api/*'].days`: it has to be a number, and is a string",
    ],
    // 前は、そのままワーカーに書き込まれて null になっていた
    [{ keep: { '/api/*': { how: 'cache-first', days: Infinity } } }, 'and may be 36500 at most'],
    [
      { keep: { '/api/*': { how: 'cache-first', entries: 1.5 } } },
      "`keep['/api/*'].entries`: it has to be a whole number",
    ],
    [{ keep: { 'api/*': 'cache-first' } }, 'api/* has to start with /'],
    [{ ignore: ['https://example.com/*'] }, 'has to start with /, which is the folder of the app'],
    [{ offline: '/offline.html' }, 'Name the file from the folder on: offline.html'],
    [{ visited: [{ signedIn: true }] }, '`visited[0].path`'],
    [{ leaveOut: '*.mp4' }, '`leaveOut`: it has to be a function, and is a string'],
  ];
  test.each(cases)('%j は、どこをどう直すかを言って止める', (options, message) => {
    expect(() => settings(options)).toThrow(message);
  });

  test('無い名前の設定は、止めずに教える', () => {
    const { notes } = settings({ need: ['/*.wasm'], icon: undefined });
    expect(notes).toEqual(['there is no option `need`, so it does nothing']);
  });

  test('base は、最後の / をそろえる', () => {
    const all = ['/', '', './', '/app', '/app//', 'https://cdn.example.com/a'];
    expect(all.map((base) => String(baseOf(base)))).toEqual([
      '/',
      './',
      './',
      '/app/',
      '/app/',
      'https://cdn.example.com/a/',
    ]);
  });
});

describe('manifest', () => {
  test('合わない所だけを外して教え、ほかは書いてある順のまま残す', () => {
    const written = {
      theme_color: 5,
      name: 'x',
      future: { any: 1 },
      icons: [{ sizes: '1x1' }, { src: 'a.png', later: true }, 'b.png'],
      shortcuts: [{ name: 'a', url: './a', icons: [{ src: '%zz' }] }],
      display_override: ['borderless'],
    };
    const { manifest, notes } = manifestFrom(written);
    expect(JSON.stringify(manifest)).toBe(
      JSON.stringify({
        name: 'x',
        future: { any: 1 },
        icons: [{ src: 'a.png', later: true }],
        shortcuts: [{ name: 'a', url: './a', icons: [] }],
        display_override: ['borderless'],
      }),
    );
    expect(notes).toEqual([
      '`theme_color` in the manifest is left out: it has to be text, and is a number',
      '`icons[0]` in the manifest is left out: it has no `src`',
      '`icons[2]` in the manifest is left out: it has to be an object',
      '`shortcuts[0].icons[0].src` in the manifest is left out: %zz has a % that stands for nothing. Write %25 for a %',
      '`shortcuts[0].icons[0]` in the manifest is left out: it has no `src`',
    ]);
  });

  test('正しいものは、そのまま通す', () => {
    const written = {
      start_url: '',
      share_target: { action: '/s', params: { files: { name: 'f', accept: 'image/*' } } },
      protocol_handlers: [{ protocol: 'web+x', url: '/open/%s' }],
      file_handlers: [{ action: '/', accept: { 'text/plain': ['.txt'] } }],
    };
    expect(manifestFrom(written)).toEqual({ manifest: written, notes: [] });
  });
});
