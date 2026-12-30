/**
 * カタログの中の @okeru/pwa。各カタログの `__mocks__/@okeru/pwa.ts` が、本物の代わりに読ませる。
 * 本物は、更新が来たときや、つながらないときにしか状態が変わらない。ここでは `showPwa()` で、どの状態でもすぐに出せる。
 */
import type { Pwa, PwaState, Received } from '@okeru/pwa';
import { fn } from '@soroe/soroe/test';

const QUIET: PwaState = {
  canInstall: false,
  way: undefined,
  installed: false,
  ready: false,
  version: undefined,
  until: undefined,
  online: true,
  copied: undefined,
};

let state = QUIET;
const listeners = new Set<(state: PwaState) => void>();

/** この状態にする。書かなかった所は、何も起きていないとき（つながっていて、更新も無い）のまま */
export function showPwa(change: Partial<PwaState> = {}): void {
  const way = change.way;
  state = { ...QUIET, canInstall: way !== undefined, ...change };
  listeners.forEach((listener) => listener(state));
}

/** ボタンが呼んだか、見本の `play` で見る */
export const update = fn();
export const install = fn(async () => true);
export const forget = fn(async () => undefined);

export const startPwa = (): Pwa => ({
  get: () => state,
  subscribe(listener) {
    listeners.add(listener);
    listener(state);
    return () => {
      listeners.delete(listener);
    };
  },
  update,
  install,
  forget,
});

/** 本物は端末の画面をつけたままにする。止める関数だけを返す */
export const stopAwake = fn();
export const keepAwake = fn(() => stopAwake);

let receiver: ((received: Received) => unknown) | undefined;
export function onReceived(listener: (received: Received) => unknown): () => void {
  receiver = listener;
  return () => {
    if (receiver === listener) receiver = undefined;
  };
}
/** ほかのアプリから共有されたことにする */
export const share = (received: Received): unknown => receiver?.(received);
