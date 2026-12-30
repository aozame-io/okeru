/**
 * The middleware for hono on a server. Says in the head of every page what okeru wrote into the folder of files, and
 * starts the service worker. Runs on every server hono does, so it reads no files and uses nothing of Node or Bun.
 */
import { onlyTags, tagsIn, withTags } from '../../core/src/app/head';
import { lateStartSource, START_FILE } from './shared/start';

/** The part of hono's context this uses, written here so that hono is not a dependency. */
type Context = { readonly req: { readonly path: string }; res: Response };

/** What okeru wrote into the folder of files, and the script beside it. */
const MANIFEST = {
  tag: 'link',
  attributes: { rel: 'manifest', href: '/manifest.webmanifest', crossorigin: 'use-credentials' },
} as const;
const SCRIPT = `<script src="/${START_FILE}" defer></script>`;

/** A page, and not a part of one that a script asked for, which has no head. */
const WHOLE = /^\s*(?:<!--|<!doctype\b|<html\b|<head\b)/iu;
/** Where the head is over. Its end may be left out. */
const HEAD_OVER = /<\/head>|<body\b/iu;
/** So much of the start tells whether it is a whole page. */
const ENOUGH = 32;

/**
 * A page that links a manifest is left as it is. Those of the build came through okeru already, and the worker looks
 * whether they are as the build wrote them.
 */
const withHead = (page: string): string =>
  WHOLE.test(page) && !tagsIn(page).some(({ rel }) => rel?.toLowerCase() === 'manifest')
    ? withTags(page, [MANIFEST], SCRIPT)
    : page;

/** Holds back the page until its head is there, and lets the rest through as it comes. */
function headStream(): TransformStream<Uint8Array, Uint8Array> {
  const decoder = new TextDecoder('utf-8', { ignoreBOM: true });
  const encoder = new TextEncoder();
  let head: string | undefined = '';
  return new TransformStream({
    transform(chunk, controller) {
      const text = decoder.decode(chunk, { stream: true });
      if (head === undefined) {
        controller.enqueue(encoder.encode(text));
        return;
      }
      head += text;
      const part = head.trimStart().length >= ENOUGH && !WHOLE.test(head);
      if (!part && !HEAD_OVER.test(onlyTags(head))) return;
      controller.enqueue(encoder.encode(withHead(head)));
      head = undefined;
    },
    flush(controller) {
      const rest = decoder.decode();
      const last = head === undefined ? rest : withHead(head + rest);
      if (last !== '') controller.enqueue(encoder.encode(last));
    },
  });
}

let warned = false;

/** Whether a response is a page that can be changed. */
function isPage({ body, headers }: Response): boolean {
  const type = headers.get('content-type') ?? '';
  if (body === null || !/^text\/html\b/iu.test(type)) return false;
  if (/charset=(?!"?utf-?8\b)/iu.test(type)) return false;
  if (!headers.has('content-encoding')) return true;
  if (!warned) {
    warned = true;
    console.warn(
      'okeru: a page was compressed before okeru() saw it. Use compress() before okeru()',
    );
  }
  return false;
}

/** Makes the pages of the app installable and usable offline: `app.use(okeru())`. */
export function okeru(): (context: Context, next: () => Promise<void>) => Promise<void> {
  return async (context, next) => {
    await next();
    const { res } = context;
    // Where the folder has the script, as it does when okeru wrote it, that one is served
    if (context.req.path === `/${START_FILE}`) {
      if (res.ok && /\bjavascript\b/iu.test(res.headers.get('content-type') ?? '')) return;
      context.res = new Response(lateStartSource, {
        headers: { 'content-type': 'text/javascript; charset=utf-8' },
      });
      // hono takes over the headers of the response before
      context.res.headers.delete('content-length');
      return;
    }
    if (!isPage(res)) return;
    context.res = new Response(res.body?.pipeThrough(headStream()), res);
    context.res.headers.delete('content-length');
  };
}
