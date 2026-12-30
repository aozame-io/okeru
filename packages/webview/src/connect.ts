/** What the page loads from other sites, and may not (`connect`). Only what stands in its files as an address is found. */
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';

/** Whether the window lets it through. `host/src/host/connect.rs` has the same rule. */
export function mayConnect(rules: readonly string[], address: string): boolean {
  const { protocol, hostname, port, host } = new URL(address);
  return rules.some((rule) => {
    if (rule === 'all') return true;
    if (rule === 'local') return /^(?:localhost|127\.0\.0\.1|.*\.local(?:host)?)$/u.test(hostname);
    const isAnyPort = rule.endsWith(':*');
    const [scheme, written = ''] = rule.replace(/:\*$/u, '').split('//');
    if (scheme !== protocol) return false;
    const wide = /^\*(?<end>\.[^:]+)?(?::(?<port>\d+))?$/u.exec(written)?.groups;
    if (wide === undefined) {
      const named = new URL(`${protocol}//${written}`);
      return isAnyPort ? named.hostname === hostname : named.host === host;
    }
    const usual = protocol === 'https:' ? '443' : '80';
    return (
      hostname.endsWith(wide['end'] ?? '') &&
      (isAnyPort || (wide['port'] ?? usual) === (port === '' ? usual : port))
    );
  });
}

/** Or a comment, so that no tag is found in one. That has no name. */
const TAG =
  /<!--[\s\S]*?-->|<(?<name>script|link|img|iframe|source|video|audio|embed)\b(?<rest>[^>]*)>/giu;
/** Those of a `<link>` that load something. The others only tell of it, such as `canonical`. */
const LOADS = /\brel=["']?[^"'>]*\b(?:stylesheet|icon|preload|modulepreload|manifest)\b/iu;
const ADDRESS = /\s(?:src|href)=["']?(?<address>https?:\/\/[^\s"'>]+)/iu;
const IN_STYLE = /(?:url\(\s*["']?|@import\s+["'])(?<address>https?:\/\/[^\s"')]+)/giu;

function loadedBy(name: string, text: string): string[] {
  const styled = [...text.matchAll(IN_STYLE)].map(({ groups }) => groups?.['address'] ?? '');
  if (name.endsWith('.css')) return styled;
  const tags = [...text.matchAll(TAG)]
    .filter(
      ({ groups }) =>
        groups?.['name']?.toLowerCase() !== 'link' || LOADS.test(groups['rest'] ?? ''),
    )
    .map(({ groups }) => ADDRESS.exec(groups?.['rest'] ?? '')?.groups?.['address'] ?? '');
  return [...styled, ...tags];
}

/** What to say to whoever makes the app, where something would not come. */
export async function notConnected(
  page: string,
  rules: readonly string[],
): Promise<string | undefined> {
  const names = await readdir(page, { recursive: true });
  const all = await Promise.all(
    names
      .filter((name) => /\.(?:html?|css)$/iu.test(name))
      .map(async (name) => loadedBy(name.toLowerCase(), await readFile(join(page, name), 'utf8'))),
  );
  const lost = all.flat().filter((one) => URL.canParse(one) && !mayConnect(rules, one));
  const origins = [...new Set(lost.map((one) => new URL(one).origin))];
  if (origins.length === 0) return undefined;
  const wanted = origins.map((origin) => `'${origin}'`).join(', ');
  return `the page loads from ${origins.join(' and ')}, and the app may not connect there. Write connect: [${wanted}] in okeru.config.ts, or put the files into the app: https://aozame-io.github.io/okeru/webview/connect`;
}
