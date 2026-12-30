/** What the Vite plugins of okeru do for the crates in `wasm` of okeru.config.ts. Both have it, and where both are, one does it. */
import { join } from 'node:path';

import { wasmConfigIn } from '../configFile';
import { isIn } from '../isIn';
import { buildAgain, reasonOf, type Serving } from './again';
import { checkCalls, tellCalls } from './typeCheck';
import { uncached, type Answering } from './uncached';
import { MODULES, prepareWasm, type Wasm } from './wasm';

type Settings = {
  optimizeDeps: { exclude: string[] };
  server: { watch: { ignored: ((path: string) => boolean)[] } };
};
/** The part of what Vite has settled that is used here. */
export type Resolved = {
  command: string;
  plugins?: readonly { name: string }[];
  /** Vite starts again when one of these changes. */
  configFileDependencies?: string[];
  /** Left out in some tests. */
  worker?: { format: string };
};
/** Those that have this part. The first that is there does the work. */
const HAVE = ['okeru', 'okeru-webview', 'okeru-webview:dev'] as const;

export type WasmPart = {
  settings: (given?: unknown, env?: { isPreview?: boolean }) => Settings;
  prepare: (folder: string, config: Resolved) => Promise<void>;
  /** For a build, once all that the page may import is there. */
  check: () => Promise<void>;
  serve: (server: Answering & Serving) => void;
};

export function wasmPart(plugin: (typeof HAVE)[number], tell: (note: string) => void): WasmPart {
  let crates: readonly string[] = [];
  let last: Wasm = { folders: [], targets: [], isChanged: false, hasOtherTypes: false };
  let trouble: string | undefined;
  let own = '.';
  let isBuild = false;
  /** Only what was built is served. */
  let isShown = false;
  return {
    settings: (_, { isPreview = false } = {}) => {
      isShown = isPreview;
      return {
        // They change while the app is being made, and Vite would keep those of before
        optimizeDeps: { exclude: [MODULES] },
        server: {
          watch: {
            ignored: [
              (path) =>
                [...last.targets, ...crates.map((crate) => join(crate, 'target'))].some((target) =>
                  isIn(path, target),
                ),
            ],
          },
        },
      };
    },
    async prepare(folder, { command, plugins = [], configFileDependencies, worker }) {
      const first = HAVE.find((name) => plugins.some((one) => one.name === name));
      if (isShown || (first ?? plugin) !== plugin) return;
      own = folder;
      isBuild = command === 'build';
      const file = await wasmConfigIn(folder);
      if (file === undefined || file.value.length === 0) return;
      crates = file.value;
      configFileDependencies?.push(file.path);
      // The module waits until it has started, which only a worker of this kind can
      if (worker !== undefined) worker.format = 'es';
      try {
        last = await prepareWasm(crates, folder, !isBuild, tell);
      } catch (error) {
        if (isBuild) throw error;
        trouble = reasonOf(error);
      }
    },
    // While it is being made, the editor shows them, and a page half written is still to be seen
    async check() {
      if (isBuild && crates.length > 0) await checkCalls(MODULES, own, tell);
    },
    serve(server) {
      uncached(server);
      if (crates.length === 0) return;
      buildAgain(server, {
        plugin,
        trouble,
        folders: () => [...crates, ...last.folders],
        async build() {
          last = await prepareWasm(crates, own, true, tell);
          if (last.hasOtherTypes) void tellCalls(MODULES, own, tell);
          return last.isChanged;
        },
      });
    },
  };
}
