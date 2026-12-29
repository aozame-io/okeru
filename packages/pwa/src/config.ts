/** `okeru.config.ts`, for whoever writes it. Both packages have this same file, so that one of them is enough. */
import type { WebviewConfig } from '../../webview/src/options';
import type { FinishOptions } from './options';

export type Config = {
  /** For `@okeru/pwa`: what the plugins and the command `okeru` are told. */
  pwa?: FinishOptions;
  /** For `@okeru/webview`: what its plugin and the command `okeru-webview` are told. */
  webview?: WebviewConfig;
};

/** Gives back what it gets. The editor knows by it what can be written. */
export const defineConfig = (config: Config): Config => config;
