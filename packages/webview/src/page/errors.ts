/**
 * Errors that nobody has caught go into the file that the person can hand to the maker of the app (`host/src/app/log.rs`). An error often
 * quotes what it stumbled over, such as a text of the person, and that stays out of it.
 */
import { ask, system } from './ask';

/** Whether the app has such a file. */
declare const ERRORS: boolean;

/** From one page. A page that goes wrong over and over says no more after that. */
const MOST = 50;
const LONGEST = 2000;
const FRAMES = 30;
/** An error may be there because of another one, and that one again. */
const DEEPEST = 3;

/** Only the file and the place in it, for the rest of an address may have a password in it: `app://localhost/assets/a.js?x=1:2:3` is `/assets/a.js:2:3`. */
const PLACES = /\b[a-z][a-z-]*:\/\/[^/\s)]*([^?#\s)]*)(?:[?#][^\s)]*?)?(?=:\d+:\d+|[\s)]|$)/gu;
const withoutSites = (text: string): string =>
  text.replaceAll(/\bdata:[^\s)]*/gu, 'data:…').replaceAll(PLACES, '$1');
/** `JSON.parse` and `new URL` say it in double quotes. There may be more of these in the text itself, so all between the first and the last goes. */
const cleaned = (text: string): string =>
  withoutSites(text.replace(/".*"/su, '"…"')).slice(0, LONGEST);

/** The one of Windows says the error itself first, with all its lines, and the others do not. */
export function framesOf(stack: string, message: string, isWindows: boolean): string[] {
  const from = isWindows ? stack.indexOf(message) + message.length : 0;
  return stack
    .slice(from)
    .split('\n')
    .filter((line) => (isWindows ? line.startsWith('    at ') : line !== ''))
    .map((line) => line.trim())
    .slice(0, FRAMES)
    .map((line) => withoutSites(line).slice(0, 300));
}

function linesOf(error: unknown, isWindows: boolean, depth = 0): string[] {
  if (typeof error === 'string') return [cleaned(error)];
  // What is in it could be anything
  if (!(error instanceof Error)) return [`not an Error but ${kindOf(error)}`];
  const { name, message, stack, cause } = error;
  return [
    `${name}: ${cleaned(message)}`,
    ...framesOf(typeof stack === 'string' ? stack : '', message, isWindows).map(
      (line) => `  ${line}`,
    ),
    ...(cause === undefined || cause === null || depth === DEEPEST
      ? []
      : ['because of', ...linesOf(cause, isWindows, depth + 1)]),
  ];
}
const kindOf = (value: unknown): string =>
  typeof value === 'object' && value !== null
    ? Object.prototype.toString.call(value).slice(8, -1)
    : typeof value;
export const textOf = (error: unknown, isWindows = system === 'windows'): string =>
  linesOf(error, isWindows).join('\n').slice(0, 10_000);

async function send(said: string): Promise<void> {
  try {
    await ask('error', JSON.stringify(said));
  } catch {
    // Were it thrown, it would come here again
  }
}
const known = new Set<string>();
/** `text`: what the browser says when there is no error to look at. */
export function told({ error, text = '' }: { error?: unknown; text?: string }): void {
  const said = error === undefined || error === null ? cleaned(text) : textOf(error);
  if (said === '' || known.has(said) || known.size >= MOST) return;
  known.add(said);
  void send(said);
}

/** After the page has heard of it: with `preventDefault()` it says that it has dealt with it. */
const later = (event: Event, tell: () => void): void => {
  setTimeout(() => {
    if (!event.defaultPrevented) tell();
  });
};
export function hearErrors(): void {
  if (!ERRORS) return;
  addEventListener('error', (event: Event) => {
    if (!(event instanceof ErrorEvent)) return;
    const { message } = event;
    const error: unknown = event.error;
    // Nothing is wrong then: the sizes are told a frame later
    if (message.startsWith('ResizeObserver loop')) return;
    later(event, () => told({ error, text: message }));
  });
  addEventListener('unhandledrejection', (event: Event) => {
    if (!(event instanceof PromiseRejectionEvent)) return;
    const reason: unknown = event.reason;
    later(event, () => told({ error: reason, text: 'a promise failed without a reason' }));
  });
}
