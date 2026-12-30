/** Where the page may connect to is up to a policy that the window sends with it (`host/src/host/connect.rs`). */
import { ask } from './ask';

/** Whether there is one. Without it, the page may go anywhere. */
declare const CLOSED: boolean;

const told = new Set<string>();
/** Says what was kept back, and what to write so that it is not. The web view would only say so to whoever has its tools open. */
export function tellOfPolicy(): void {
  if (!CLOSED) return;
  document.addEventListener('securitypolicyviolation', ({ blockedURI, originalPolicy }) => {
    // The page may have one of its own, which has nothing to do with `connect`
    if (!originalPolicy.startsWith(`default-src 'self' ${location.origin} `)) return;
    if (!URL.canParse(blockedURI)) return;
    // `https:` stands for `wss:` as well
    const { origin } = new URL(blockedURI.replace(/^ws/u, 'http'));
    if (origin === 'null' || told.has(origin)) return;
    told.add(origin);
    console.error(
      `okeru: the page may not connect to ${origin}. Add it to \`connect\` in okeru.config.ts: https://aozame-io.github.io/okeru/webview/connect`,
    );
    void ask('blocked', JSON.stringify(origin));
  });
  // It would speak to other computers past every policy
  Reflect.deleteProperty(globalThis, 'RTCPeerConnection');
  Reflect.deleteProperty(globalThis, 'webkitRTCPeerConnection');
}
