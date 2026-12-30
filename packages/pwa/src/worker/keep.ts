/** Keeps answers that are not files of the build, such as those of an API or the images of another site. */
import type { KeepRule } from '../shared/build';
import { anywhere, pinOf, kept } from './builds';
import { DATA, matcher, mayKeep, stillKeeping, tellPages } from './data';
import { part } from './part';
import { absolute, type Asked, own, spelled } from './shared';

const PREFIX = `${DATA}keep:`;
const KEPT_AT = 'okeru-kept';
const DAY = 86_400_000;
const rules = (own.keep ?? []).map((rule) => Object.assign(rule, { takes: matcher(rule.path) }));

const tooOld = (copy: Response, { days }: KeepRule): boolean => {
  const at = copy.headers.get(KEPT_AT);
  // What another site gives without CORS cannot carry the time. Those are only limited in number
  // A time that is none is as if the copy were too old
  return at !== null && !(Date.now() - Number(at) <= days * DAY);
};

async function find(rule: KeepRule, request: Request): Promise<Response | undefined> {
  const name = PREFIX + rule.path;
  if (!(await caches.has(name))) return undefined;
  const cache = await caches.open(name);
  const found = await cache.match(request);
  return found === undefined || tooOld(found, rule) ? undefined : found;
}

/** The person is not signed in any more, or it is gone. */
const ENDED = new Set([401, 403, 404, 410]);

/** A copy that cannot be renewed any more would hide the new answer for days. */
async function dropOld(rule: KeepRule, request: Request): Promise<void> {
  const name = PREFIX + rule.path;
  if (!(await caches.has(name))) return;
  const cache = await caches.open(name);
  await cache.delete(request);
}

async function save(rule: KeepRule, request: Request, fresh: Response): Promise<void> {
  const opaque = fresh.type === 'opaque';
  if (!opaque && !mayKeep(request, fresh, rule.signedIn)) {
    if (fresh.status === 200 || ENDED.has(fresh.status)) await dropOld(rule, request);
    return;
  }
  const headers = new Headers(fresh.headers);
  headers.set(KEPT_AT, String(Date.now()));
  const { status, statusText } = fresh;
  try {
    const cache = await caches.open(PREFIX + rule.path);
    await cache.put(
      request,
      opaque ? fresh : new Response(fresh.body, { status, statusText, headers }),
    );
    // Putting an answer again moves it to the end, so the first ones are those not renewed for the longest time
    const all = await cache.keys();
    const over = all.slice(0, Math.max(0, all.length - rule.entries));
    await Promise.all(over.map((old) => cache.delete(old)));
  } catch (error) {
    // The page has its answer all the same
    console.warn(`okeru: ${request.url} was not kept`, error);
    await dropOld(rule, request);
  }
}

/** The last one of each address that is being kept. */
const saving = new Map<string, Promise<void>>();

/** One after the other for the same address: an answer that takes long to write would otherwise end up over a newer one. */
async function inTurn(url: string, task: () => Promise<void>): Promise<void> {
  const before = saving.get(url);
  const wait = async (): Promise<void> => {
    await Promise.allSettled([before]);
    await task();
  };
  const mine = wait();
  saving.set(url, mine);
  try {
    await mine;
  } finally {
    if (saving.get(url) === mine) saving.delete(url);
  }
}

async function differs(one: Response, other: Response): Promise<boolean> {
  if (one.type === 'opaque' || other.type === 'opaque') return false;
  const [a, b] = await Promise.all([one.arrayBuffer(), other.arrayBuffer()]);
  if (a.byteLength !== b.byteLength) return true;
  const right = new Uint8Array(b);
  return new Uint8Array(a).some((byte, at) => byte !== right[at]);
}

async function answer(event: Asked, rule: KeepRule): Promise<Response> {
  const { request } = event;
  // A page of an older build may still ask for a file of its own
  const { build } = await pinOf(event.clientId);
  const file = await anywhere([build], spelled(request.url));
  if (file !== undefined) return part(request, file);
  const old = await find(rule, request);
  if (request.headers.has('range')) return old === undefined ? fetch(request) : part(request, old);
  const keeping = stillKeeping();
  // The page can ask for a new answer: fetch(url, { cache: 'reload' })
  const insists = ['reload', 'no-store', 'no-cache'].includes(request.cache);
  // Nobody can see whether an opaque answer is an error, so it is renewed each time instead of staying for days
  const how =
    rule.how === 'cache-first' && old?.type === 'opaque' ? 'stale-while-revalidate' : rule.how;
  if (old !== undefined && how === 'cache-first' && !insists) return old;

  /** The copy the page was given before the network answered. */
  let given: Response | undefined;
  const load = async (): Promise<Response> => {
    const fresh = await fetch(request);
    const [copy, compared] = [fresh.clone(), given === undefined ? undefined : fresh.clone()];
    const after = async (): Promise<void> => {
      if (!keeping()) return;
      await inTurn(request.url, async () => {
        if (keeping()) await save(rule, request, copy);
      });
      if (given !== undefined && compared?.ok === true && (await differs(given, compared))) {
        await tellPages({ okeru: 'changed', url: request.url });
      }
    };
    event.waitUntil(after());
    return fresh;
  };
  const giveOld = (copy: Response): Response => {
    given = copy.clone();
    return copy;
  };
  const coming = load();
  // Keeps the worker running until the answer is kept, also when the page already has the copy
  event.waitUntil(Promise.allSettled([coming]));

  if (old !== undefined && !insists) {
    if (how === 'stale-while-revalidate') return giveOld(old);
    const late = new Promise<undefined>((resolve) => {
      setTimeout(resolve, rule.seconds * 1000);
    });
    try {
      return (await Promise.race([coming, late])) ?? giveOld(old);
    } catch {
      return old;
    }
  }
  try {
    return await coming;
  } catch (error) {
    const standIn =
      old ?? (rule.orElse === undefined ? undefined : await kept(own.id, absolute(rule.orElse)));
    if (standIn === undefined) throw error;
    return standIn;
  }
}

/** The answer to a request one of the rules is for. */
export function answerKept(event: Asked): Promise<Response> | undefined {
  if (event.request.method !== 'GET' || event.request.mode === 'navigate') return undefined;
  const rule = rules.find(({ takes }) => takes(event.request.url));
  return rule === undefined ? undefined : answer(event, rule);
}

async function tidyOne(name: string): Promise<void> {
  const rule = rules.find(({ path }) => name === PREFIX + path);
  if (rule === undefined) {
    await caches.delete(name);
    return;
  }
  const cache = await caches.open(name);
  const all = await cache.keys();
  await Promise.all(
    all.map(async (request) => {
      const found = await cache.match(request, { ignoreVary: true });
      if (found === undefined) return;
      // An earlier build may have kept what is for one person only, and this one does not
      const allowed = found.type === 'opaque' || mayKeep(request, found, rule.signedIn);
      if (!allowed || tooOld(found, rule)) await cache.delete(request);
    }),
  );
}

/** Drops what is too old, and what an earlier build had a rule for. */
export async function tidyKept(): Promise<void> {
  const names = await caches.keys();
  await Promise.all(names.filter((name) => name.startsWith(PREFIX)).map(tidyOne));
}
