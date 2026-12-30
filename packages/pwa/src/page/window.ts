/** What a window of `@okeru/webview` does for the page in the place of a service worker, which it has none of. */
import type { NoticeMessage } from '../push/message';
import type { PushServer, PushState } from './push';

export type UpdateOptions = {
  every?: number;
  within?: number;
  reload?: () => boolean | Promise<boolean>;
};
export type UpdateState = {
  ready: boolean;
  version: string | undefined;
  until: Date | undefined;
};
export type Updates = {
  /** Calls the listener now and on every change. */
  subscribe: (listener: (state: UpdateState) => void) => void;
  /** Goes on as the newer version. */
  update: () => void;
};
/** One of an older `@okeru/webview` cannot update itself. */
type AppWindow = {
  startUpdates?: (options: UpdateOptions) => Updates;
  notify?: (options: NoticeMessage & { at?: Date }) => Promise<'on' | 'refused'>;
  closeNotice?: (tag: string) => Promise<void>;
  startPush?: (server: PushServer) => Promise<PushState>;
  renewPush?: (server: PushServer) => Promise<PushState>;
  stopPush?: () => Promise<PushSubscriptionJSON | undefined>;
};

/** The window puts it there before the page runs. A browser has none. */
export const appWindow = (): AppWindow | undefined =>
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- @okeru/webview has it from the types above
  (globalThis as { okeruWindow?: AppWindow }).okeruWindow;
