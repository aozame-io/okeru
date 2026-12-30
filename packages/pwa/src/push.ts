/**
 * `@okeru/pwa/push`: sends notifications from a server. Runs on everything that has fetch() and Web Crypto, such as Bun, Node,
 * Deno and Cloudflare Workers, so it reads no files and uses nothing of one of them.
 */
import { tableIn } from '../../core/src/shape';
import { encode, fromText } from './push/bytes';
import { deviceIn, endpointIn, type PushDevice } from './push/device';
import { encrypt, MOST } from './push/encrypt';
import { PUBLIC_LENGTH, readKey, type ServerKey, tokenFor } from './push/key';
import type { NoticeMessage } from './push/message';
import {
  handOut,
  isAsking,
  isWindow,
  type PushQueue,
  queueInMemory,
  written as waiting,
} from './push/queue';

export type { PushDevice } from './push/device';
export type { PushQueue, WaitingNotice } from './push/queue';

export type PushMessage = NoticeMessage & {
  /** Wakes a phone that lies there unused. For what cannot wait, such as a call or a message of a person. */
  urgent?: boolean;
  /** For how long it is worth something to a device that is off. Left out, four weeks. With 0 only one that is on gets it. */
  hours?: number;
};

export type PushOptions<Who = undefined> = {
  /** The secret that `okeru push-key` makes, such as `process.env.OKERU_PUSH_KEY`. */
  key: string | undefined;
  /** The address of the app, such as `https://app.example.com`. */
  site: string;
  /** Keeps a device, in place of one with the same `endpoint`. It is called again now and then for the same one. */
  save?: (device: PushDevice, who: Who) => unknown;
  /**
   * Forgets a device that turned notifications off, or that is gone. `who` is the one that `answer()` was called with, and undefined
   * when `send()` found the device gone.
   */
  remove?: (endpoint: string, who: Who | undefined) => unknown;
  /**
   * Where notifications wait for the windows of `@okeru/webview`, which ask for them. Left out, it is the memory of this process, and
   * that is enough for a server that is one process and runs all the time.
   */
  queue?: PushQueue;
};

export type PushResult = {
  /** How many the push services took. Whether somebody saw them, nobody says. */
  sent: number;
  /** Those that are gone, which `remove` was called with. */
  gone: string[];
  /** Those it did not work for this time. */
  failed: { device: PushDevice; reason: string }[];
};

export type Push<Who = undefined> = {
  /** Answers what `startPush()` of the page asks. `who` is handed on to `save` and `remove`. */
  answer: (
    ...given: undefined extends Who ? [request: Request, who?: Who] : [request: Request, who: Who]
  ) => Promise<Response>;
  /** Sends one message to these devices. */
  send: (devices: readonly PushDevice[], message: PushMessage) => Promise<PushResult>;
};

const LONGEST_HOURS = 24 * 28;
/** So many are sent at the same time. */
const TOGETHER = 50;
/** In milliseconds. One that does not answer holds up the others. */
const PATIENCE = 30_000;
/** Nothing a browser says about itself is longer. */
const LONGEST_REQUEST = 8192;

function siteOf(site: string): URL {
  if (!URL.canParse(site) || !/^https?:$/u.test(new URL(site).protocol)) {
    throw new Error(
      'okeru: `site` is to be the address of the app, such as https://app.example.com',
    );
  }
  return new URL(site);
}

/** In the form of Declarative Web Push, which Safari shows by itself, and okeru's worker in the others. */
function written(message: PushMessage, site: URL): string {
  const { title, body, open = '/', icon, image, badge, tag, silent, buttons = [] } = message;
  if (title === '') throw new Error('okeru: a notification needs a title');
  const at = (address: string): string => {
    if (!URL.canParse(address, site)) throw new Error(`okeru: ${address} is no address to open`);
    return new URL(address, site).href;
  };
  return JSON.stringify({
    web_push: 8030,
    notification: {
      title,
      body,
      navigate: at(open),
      icon: icon === undefined ? undefined : at(icon),
      image: image === undefined ? undefined : at(image),
      app_badge: badge,
      tag,
      silent,
      actions: buttons.map(({ title: label, open: page }, place) => ({
        action: String(place),
        title: label,
        navigate: at(page),
      })),
    },
  });
}

/** The window has the pages itself, wherever the server is, but not the pictures that lie there. */
function inWindow(
  { title, body, open, icon, image, badge, tag, silent, buttons = [] }: PushMessage,
  site: URL,
): NoticeMessage {
  const page = (address: string): string => {
    const { origin, pathname, search, hash } = new URL(address, site);
    return origin === site.origin ? pathname + search + hash : '/';
  };
  return {
    title,
    ...(body === undefined ? {} : { body }),
    ...(open === undefined ? {} : { open: page(open) }),
    ...(icon === undefined ? {} : { icon: new URL(icon, site).href }),
    ...(image === undefined ? {} : { image: new URL(image, site).href }),
    ...(badge === undefined ? {} : { badge }),
    ...(tag === undefined ? {} : { tag }),
    ...(silent === undefined ? {} : { silent }),
    buttons: buttons.map((button) => ({ title: button.title, open: page(button.open) })),
  };
}

type Ready = { body: (device: PushDevice) => Promise<BodyInit>; headers: Record<string, string> };
type Outcome = 'sent' | 'gone' | { reason: string };

async function sendOne(
  { endpoint, keys }: PushDevice,
  { body, headers }: Ready,
  token: (service: string) => Promise<string>,
): Promise<Outcome> {
  try {
    const answer = await fetch(endpoint, {
      method: 'POST',
      headers: { ...headers, authorization: await token(new URL(endpoint).origin) },
      body: await body({ endpoint, keys }),
      redirect: 'manual',
      signal: AbortSignal.timeout(PATIENCE),
    });
    if (answer.ok) {
      await answer.body?.cancel();
      return 'sent';
    }
    const why = await answer.text();
    if (answer.status === 404 || answer.status === 410) return 'gone';
    return { reason: `${String(answer.status)} ${why.slice(0, 200)}`.trim() };
  } catch (error) {
    return { reason: error instanceof Error ? error.message : String(error) };
  }
}

/** Not all at once, since servers have only so many connections. */
async function inTurns<Item, Out>(
  items: readonly Item[],
  work: (item: Item) => Promise<Out>,
): Promise<Out[]> {
  if (items.length === 0) return [];
  const first = await Promise.all(items.slice(0, TOGETHER).map(work));
  return [...first, ...(await inTurns(items.slice(TOGETHER), work))];
}

const empty = (status: number): Response => new Response(null, { status });

/** Everything the server needs for notifications: `answer` for the page, and `send`. */
export function createPush<Who = undefined>({
  key,
  site,
  save,
  remove,
  queue = queueInMemory(),
}: PushOptions<Who>): Push<Who> {
  const home = siteOf(site);
  // Apple takes only a real https address, and no localhost. While developing there is none
  const sender = home.protocol === 'https:' ? home.origin : 'https://example.com';
  let read: Promise<ServerKey> | undefined;
  /** Not before it is needed, so that a server without a key still starts. */
  const own = (): Promise<ServerKey> => {
    read ??= readKey(key);
    return read;
  };

  async function change(request: Request, who: Who): Promise<Response> {
    // A page of another site can send a form without being asked, but no JSON
    if (!/^application\/json\b/iu.test(request.headers.get('content-type') ?? ''))
      return empty(415);
    const text = await request.text();
    if (text.length > LONGEST_REQUEST) return empty(413);
    const said = tableIn(text);
    if (request.method === 'POST' && isAsking(said))
      return (await handOut(queue, said, request.signal)) ?? empty(400);
    if (request.method === 'DELETE') {
      const endpoint = endpointIn(said['endpoint']);
      if (endpoint === undefined) return empty(400);
      await remove?.(endpoint, who);
      if (isWindow(endpoint)) {
        const left = await queue.all(endpoint);
        await queue.remove(left.map(({ id }) => id));
      }
      return empty(204);
    }
    const device = deviceIn(said);
    if (device === undefined) return empty(400);
    if (save === undefined) throw new Error('okeru: createPush() needs `save` to keep a device');
    await save(device, who);
    return empty(204);
  }

  return {
    async answer(request, who?: Who) {
      if (request.method === 'GET') {
        const { publicKey } = await own();
        return Response.json({ key: publicKey }, { headers: { 'cache-control': 'no-store' } });
      }
      if (request.method !== 'POST' && request.method !== 'DELETE') return empty(405);
      // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the type of answer() asks for it where it is needed
      return change(request, who as Who);
    },

    async send(devices, message) {
      const { urgent = false, hours = LONGEST_HOURS } = message;
      const text = encode(written(message, home));
      if (text.length > MOST) {
        throw new Error(
          `okeru: a notification has room for ${String(MOST)} bytes, and this one has ${String(text.length)}. Send less, and let the page fetch the rest`,
        );
      }
      if (!(hours >= 0 && hours <= LONGEST_HOURS)) {
        throw new Error(`okeru: \`hours\` is from 0 to ${String(LONGEST_HOURS)}`);
      }
      const server = await own();
      const tokens = new Map<string, Promise<string>>();
      const token = (service: string): Promise<string> => {
        const made = tokens.get(service) ?? tokenFor(server, service, sender);
        tokens.set(service, made);
        return made;
      };
      const ready: Ready = {
        headers: {
          'content-type': 'application/notification+json',
          'content-encoding': 'aes128gcm',
          ttl: String(Math.round(hours * 3600)),
          urgency: urgent ? 'high' : 'normal',
        },
        body: ({ keys }) => {
          const open = fromText(keys.p256dh, PUBLIC_LENGTH);
          const secret = fromText(keys.auth, 16);
          if (open === undefined || secret === undefined) throw new Error('its keys are broken');
          return encrypt(text, { open, secret });
        },
      };
      const forWindow = waiting(inWindow(message, home), hours);
      const keep = async (endpoint: string): Promise<Outcome> => {
        try {
          await queue.add({ id: crypto.randomUUID(), endpoint, text: forWindow });
          return 'sent';
        } catch (error) {
          return { reason: error instanceof Error ? error.message : String(error) };
        }
      };
      const results = await inTurns(devices, async (given) => {
        // What was kept may have come another way than through answer()
        const device = deviceIn(given);
        const outcome: Outcome =
          device === undefined
            ? { reason: 'this is no device of a push service' }
            : isWindow(device.endpoint)
              ? await keep(device.endpoint)
              : await sendOne(device, ready, token);
        return { device: given, outcome };
      });
      const gone = results.flatMap(({ device, outcome }) =>
        outcome === 'gone' ? [device.endpoint] : [],
      );
      await inTurns(gone, async (endpoint) => {
        await remove?.(endpoint, undefined);
      });
      return {
        sent: results.filter(({ outcome }) => outcome === 'sent').length,
        gone,
        failed: results.flatMap(({ device, outcome }) =>
          typeof outcome === 'object' ? [{ device, reason: outcome.reason }] : [],
        ),
      };
    },
  };
}
