/** okeru.config.toml を読む所と、エディターに渡す JSON Schema が、同じ決まりで見ること */
import { afterEach, describe, expect, test } from 'bun:test';
import { join } from 'node:path';

import Ajv, { type AnySchemaObject } from 'ajv';
import type { InferInput } from 'valibot';

import type { Config as MobileModel } from '../../mobile/src/model/options';
import type { MobileConfig } from '../../mobile/src/options';
import { pwaConfigIn } from '../../pwa/src/build/configFile';
import type { Settings } from '../../pwa/src/build/model/options';
import type { FinishOptions } from '../../pwa/src/build/options';
import { clear, projectOf } from '../../pwa/tests/apps';
import { webviewConfigIn } from '../../webview/src/configFile';
import type { Config as WebviewModel } from '../../webview/src/model/options';
import type { WebviewConfig } from '../../webview/src/options';
import { configSchema } from '../schema';

afterEach(clear);
const NAME = 'okeru.config.toml';
const schema = await configSchema();
const editor = new Ajv({ allErrors: true, strictTypes: false }).compile(
  // 「無い」の書き方だけが違う
  schema as AnySchemaObject,
);

/** 読んだときに言われること。無ければ undefined */
async function saidOf(text: string): Promise<string | undefined> {
  const root = await projectOf({ [NAME]: text });
  try {
    await pwaConfigIn(root);
    await webviewConfigIn(root);
    return undefined;
  } catch (error) {
    return error instanceof Error ? error.message : 'no error';
  }
}
const isFineInEditor = (text: string): boolean => editor(Bun.TOML.parse(text)) === true;

const RIGHT = `
wasm = ["search"]

[pwa]
ignore = ["/a"]
needs = ["/*.wasm"]
visited = ["/articles/*", { path = "/me/*", signedIn = true }]
splash = { dark = "#000000" }
offline = { "/settings/*" = "settings.html" }

[pwa.keep]
"/api/*" = { how = "network-first", days = 0.5, entries = 10 }
"https://images.example.com/*" = "cache-first"

[pwa.manifest]
name = "Notes"
launch_handler = { client_mode = ["focus-existing", "auto"] }
only_a_newer_browser_knows = 1

[webview]
page = "dist"
id = "io.example.app"
allow = { camera = { en = "To see", ja = "見るため" }, microphone = "To hear", tray = "", badge = true }
fileMenu = [{ name = { en = "Shrink", ja = "縮小" }, url = "/shrink", files = [".png"] }]
connect = ["https://api.example.com"]
sites = ["https://help.example.com"]
files = { read = "all", write = ["documents/Notes"] }
mayRun = [["sw_vers", "-productVersion"]]
icon = "assets/icon.png"
manifest = { name = "Notes" }

[webview.texts]
close = "Quit"
unsaved = { ja = "まだ保存していません", ko = "저장하지 않았습니다" }
installer = { onlyMe = { ja = "わたしだけ" } }

[webview.installer]
license = { en = "terms.txt", ja = "terms.ja.txt" }
sign = { mac = { team = "ABCDE12345" } }

[mobile]
allow = { camera = { en = "To see", ja = "見るため" }, location = true }
`;

/** 1 か所だけまちがえたもの。エディターも、読む所も、だめと言う */
const WRONG: readonly [string, string][] = [
  ['[pwa]\nworker = 1', '`worker`: it has to be text'],
  ['[pwa]\nworker = ""', '`worker`: it is empty'],
  ['[pwa]\nworker = "/sw.js"', '`worker`: it starts with /'],
  [`[pwa]\nworker = "${'a'.repeat(4097)}"`, '`worker`: it has 4097 characters'],
  ['[pwa]\nignore = ["a"]', '`ignore[0]`: a has to start with /'],
  ['[pwa]\nignore = ["/a?b"]', '`ignore[0]`: /a?b has a ? or #'],
  ['[pwa]\nkeep = { "/a" = "sometimes" }', 'which is none of network-first'],
  ['[pwa]\nkeep = { "/a" = { how = "cache-first", days = 40000 } }', 'may be 36500 at most'],
  ['[pwa]\nkeep = { "/a" = { how = "cache-first", entries = 1.5 } }', 'a whole number'],
  ['[pwa]\nkeep = { "/a" = { days = 1 } }', "`keep['/a'].how`"],
  ['[webview]\nid = "nothing"', '`id`: the id is to be like io.example.app'],
  ['[webview]\nallow = { camra = "" }', 'camra'],
  ['[webview]\nallow = { camera = false }', '`allow.camera`: it has to be text'],
  ['[webview]\nallow = { camera = { "日本語" = "見るため" } }', '日本語'],
  ['[webview.texts]\nclos = "x"', 'there is no such option'],
  ['[webview.texts]\naddToDock = "x"', 'startPwa({ texts })'],
  ['[webview]\nfiles = { read = ["nowhere"] }', 'nowhere is no folder'],
  ['[webview]\nmayRun = [[]]', '`mayRun[0]`: it is empty'],
  ['[webview.installer]\nsign = { password = "a" }', 'there is no such option'],
  ['[webview.installer]\nsign = { mac = { team = "abc" } }', 'a team is called like'],
];

describe('エディターと読む所', () => {
  test('正しいものは、どちらも通す', async () => {
    expect(isFineInEditor(RIGHT)).toBe(true);
    expect(await saidOf(RIGHT)).toBeUndefined();
  });

  test.each(WRONG)('まちがいは、どちらも止める: %s', async (text, why) => {
    expect(isFineInEditor(text)).toBe(false);
    expect(await saidOf(text)).toContain(why);
  });

  test('読むときには教えるだけの書き間違いも、エディターで分かる', () => {
    [
      '[pwa]\nkeap = {}',
      '[webiew]',
      '[webview]\nmanifest = { name = 1 }',
      '[webview]\nmac = "x64"',
      '[pwa]\nleaveOut = "a"',
    ].forEach((text) => {
      expect(isFineInEditor(text)).toBe(false);
    });
  });

  test('エディターでは分からないものは、読むときに止める', async () => {
    const only: readonly [string, string][] = [
      ['[webview]\nconnect = ["https://api.example.com/path"]', 'Write an address without a path'],
      ['[webview]\nsites = ["all"]', 'Write an address without a path'],
      ['[webview]\nfiles = { read = ["documents/../a"] }', 'it cannot have .. in it'],
      ['[webview.installer]\nsign = { windows = { command = ["a"] } }', 'it has to have {file}'],
    ];
    expect(only.map(([text]) => isFineInEditor(text))).toEqual([true, true, true, true]);
    const said = await Promise.all(only.map(([text]) => saidOf(text)));
    only.forEach(([, why], at) => {
      expect(said[at]).toContain(why);
    });
  });

  test('説明は、型のコメントと同じ', () => {
    const { pwa, webview } = schema.properties ?? {};
    const wordsOf = (part: typeof pwa, name: string): string | undefined => {
      const found = typeof part === 'object' ? part.properties?.[name] : undefined;
      return typeof found === 'object' ? found.description : undefined;
    };
    expect(wordsOf(pwa, 'worker')).toStartWith('The name of the service worker');
    expect(wordsOf(webview, 'id')).toStartWith('What the app is called among all apps');
    expect(wordsOf(webview, 'installer')).toBe('For `okeru-webview installer`.');
  });
});

describe('TOML を読む', () => {
  test('TOML の文法のまちがいは、行を言って止まる', async () => {
    const said = await saidOf('[pwa]\nworker = sw.js');
    expect(said).toStartWith(`okeru: ${NAME} cannot be read: Invalid TOML document`);
    expect(said).toContain('2:');
  });

  test('先頭に BOM があっても読め、パスはファイルのフォルダーから数える', async () => {
    const root = await projectOf({ [NAME]: '\uFEFF[pwa]\naddToWorker = "w.js"' });
    expect(await pwaConfigIn(root)).toEqual({
      path: join(root, NAME),
      value: { addToWorker: join(root, 'w.js') },
    });
  });

  test('okeru.config.ts もあれば、どちらも読まずに止まる', async () => {
    const root = await projectOf({ [NAME]: '', 'okeru.config.ts': 'export default {};' });
    await expect(pwaConfigIn(root)).rejects.toThrow(
      `there are both okeru.config.ts and ${NAME}. Keep one of them`,
    );
  });
});

/** 書き換えられるかどうかの違いをならす。省ける項目も必須にして印を付けるので、片方にだけある項目が分かる */
type Plain<T> = T extends readonly (infer Item)[]
  ? Plain<Item>[]
  : T extends object
    ? {
        -readonly [Name in keyof T]-?:
          | Plain<Exclude<T[Name], undefined>>
          | (undefined extends T[Name] ? 'left out' : never)
          | (object extends Pick<T, Name> ? 'left out' : never);
      }
    : T;
type Fits<One, Other> = [One] extends [Other] ? true : false;
type Same<One, Other> =
  Fits<Plain<One>, Plain<Other>> extends true ? Fits<Plain<Other>, Plain<One>> : false;

test('手で書いた型は、検証のモデルと同じ（ずれると型の検査が落ちる）', () => {
  // manifest は中まで型があり、leaveOut は関数の形があり、mac は「もう無い」と言うためだけにある
  const same: [
    Same<
      Omit<FinishOptions, 'manifest' | 'leaveOut'>,
      Omit<InferInput<typeof Settings>, 'manifest' | 'leaveOut'>
    >,
    Same<
      Omit<WebviewConfig, 'manifest'>,
      Omit<InferInput<typeof WebviewModel>, 'mac' | 'manifest'>
    >,
    Same<MobileConfig, InferInput<typeof MobileModel>>,
  ] = [true, true, true];
  expect(same).toEqual([true, true, true]);
});
