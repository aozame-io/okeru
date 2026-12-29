/** `okeru.config.ts`, for whoever writes it. All packages have this same file, so that one of them is enough. */
import type { MobileConfig } from '../../mobile/src/options';
import type { WebviewConfig } from '../../webview/src/options';
import type { FinishOptions } from './options';

export type Config = {
  /** For `@okeru/pwa`: what the plugins and the command `okeru` are told. */
  pwa?: FinishOptions;
  /** For `@okeru/webview`: what its plugin and the command `okeru-webview` are told. */
  webview?: WebviewConfig;
  /** For `@okeru/mobile`: what the command `okeru-mobile` is told. */
  mobile?: MobileConfig;
};

/** Gives back what it gets. The editor knows by it what can be written. */
export const defineConfig = (config: Config): Config => config;
