/** `okeru.config.ts`, for whoever writes it. All packages have this same file, so that one of them is enough. */
import type { MobileConfig } from '../../mobile/src/options';
import type { FinishOptions } from '../../pwa/src/build/options';
import type { WebviewConfig } from '../../webview/src/options';

export type Config = {
  /**
   * What you have written in Rust for the page: the folders of the crates, such as 'search'. Each becomes WebAssembly with the app, by
   * either Vite plugin, and its functions are in the module '@okeru/wasm/search' for the page.
   */
  wasm?: readonly string[];
  /** For `@okeru/pwa`: what the plugins and the command `okeru` are told. */
  pwa?: FinishOptions;
  /** For `@okeru/webview`: what its plugin and the command `okeru-webview` are told. */
  webview?: WebviewConfig;
  /** For `@okeru/mobile`: what the command `okeru-mobile` is told. */
  mobile?: MobileConfig;
};

/** Gives back what it gets. The editor knows by it what can be written. */
export const defineConfig = (config: Config): Config => config;
