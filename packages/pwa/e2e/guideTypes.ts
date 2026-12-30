/** ガイドのコードの型を見るために、代わりに置く型。使う人の所にはある物なので、ガイドで使う所だけを書く */
export const GUIDE_TYPES = {
  // Nuxt が設定のファイルに用意する関数
  'guide-nuxt.d.ts': 'declare const defineNuxtConfig: (config: { modules: string[] }) => object;',
  // 使う人の所では @types/bun にある
  'guide-bun.d.ts': `declare module 'bun:test' {
      export const test: (name: string, task: () => Promise<void>) => void;
      export const expect: (value: unknown) => { toBe: (wanted: unknown) => void };
    }
    declare module 'bun:sqlite' {
      export class Database {
        constructor(file: string);
        run(sql: string, values?: unknown[]): object;
        query(sql: string): { all: (...values: unknown[]) => unknown[] };
      }
    }`,
  // オフラインの試験の書き方のページ。@playwright/test を入れて確かめる代わりに、使う所だけを書く
  'guide-playwright.d.ts': `declare module '@playwright/test' {
      type Page = {
        goto: (url: string) => Promise<void>;
        reload: () => Promise<void>;
        evaluate: (task: () => Promise<void>) => Promise<void>;
        locator: (selector: string) => object;
      };
      type Given = { page: Page; context: { setOffline: (is: boolean) => Promise<void> } };
      export const defineConfig: (config: object) => object;
      export const test: (name: string, task: (given: Given) => Promise<void>) => void;
      export const expect: (value: object) => { toBeVisible: () => Promise<void> };
    }`,
  // ターミナルのページ。xterm.js も、使う所だけを書く
  'guide-xterm.d.ts': `declare module '@xterm/xterm' {
      export class Terminal {
        cols: number;
        rows: number;
        loadAddon(addon: object): void;
        open(parent: HTMLElement): void;
        focus(): void;
        write(data: string | Uint8Array, done?: () => void): void;
        onData(listener: (text: string) => void): object;
        onResize(listener: (size: { cols: number; rows: number }) => void): object;
      }
    }
    declare module '@xterm/addon-fit' {
      export class FitAddon {
        fit(): void;
      }
    }
    declare module '@xterm/xterm/css/xterm.css';`,
  // Rust のページの関数。ビルドが Rust から書き出す物と同じ形
  'guide-helper.d.ts': `declare module '@okeru/helper' {
      type Options = { signal?: AbortSignal | undefined };
      type Bytes = ReadableStream<Uint8Array<ArrayBuffer>>;
      export const countLines: (file: FileSystemHandle, empty: boolean, options?: Options) => Promise<number>;
      export const search: (word: string, options?: Options) => Promise<string[]>;
      export const upper: (text: Bytes, options?: Options) => Promise<Bytes>;
      export const onConfirm: (handler: (question: string) => boolean | Promise<boolean>) => () => void;
    }
    declare module '@tanstack/react-query' {
      export function useQuery<Data>(query: {
        queryKey: unknown[];
        queryFn: (given: { signal: AbortSignal }) => Promise<Data>;
      }): { data: Data | undefined; error: Error | null };
    }
    declare module '@okeru/wasm/search' {
      export function countLines(text: string, word: string): number;
    }`,
  // フレームワークの設定。本物とは apps.spec.ts で動かす
  'guide-routers.d.ts': `declare module '@react-router/dev/vite' {
      export const reactRouter: () => object;
    }
    declare module '@tanstack/router-plugin/vite' {
      export const tanstackRouter: (options: { target: 'react'; autoCodeSplitting: boolean }) => object;
    }
    declare module '@tanstack/react-start/plugin/vite' {
      export const tanstackStart: () => object;
    }
    declare module '@tanstack/react-router' {
      type Link = { rel: string; href: string; crossOrigin: 'use-credentials' };
      export const createRootRoute: (options: { head: () => { links: Link[] } }) => object;
    }
    declare module '@vitejs/plugin-react' {
      const react: () => object;
      export default react;
    }`,
  // MSW も、使う所だけを書く。本物とは msw.spec.ts で動かす
  'guide-msw.d.ts': `declare module 'msw' {
      type Handler = { info: object };
      export const http: { get: (path: string, answer: () => Response) => Handler };
      export const HttpResponse: { json: (body: unknown) => Response };
    }
    declare module 'msw/browser' {
      import type { http } from 'msw';
      export const setupWorker: (...all: ReturnType<typeof http.get>[]) => {
        start: () => Promise<unknown>;
      };
    }`,
};
