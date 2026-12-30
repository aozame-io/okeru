/**
 * What `../test.ts` adds to its own copy of an app: it does in the page what the test says. The app that is handed out has none of it.
 * `AT` stands before it: where the test listens.
 */
/* oxlint-disable unicorn/prefer-dom-node-text-content -- 人に見えている文だけを読む */
import { isText, jsonIn, tableIn, tableOf } from '../../../core/src/shape';
import type { Command, Outcome } from './commands';

declare const AT: string;

const LONGEST = 10_000;
/** So long after a click the page may begin to go to another address, for the web view asks the window about it first. */
const BEGINS = 100;
/** So long it may take to be gone. A page that is still there then stays: it has kept the person from leaving. */
const LEAVES = 3000;
const KEPT = 'okeru-test-window';
/** The page may hold these back later. */
const { fetch: ask, setTimeout: later, sessionStorage: kept } = globalThis;
const id = kept.getItem(KEPT) ?? crypto.randomUUID();
kept.setItem(KEPT, id);
/** Another one after each time that the page is loaded. */
const load = crypto.randomUUID();
const pause = (time: number): Promise<void> =>
  new Promise((resolve) => {
    later(resolve, time);
  });

let leaving = 0;
globalThis.addEventListener('beforeunload', () => {
  leaving = Date.now();
});
/** Never ends in a page that goes away. What comes next is then for the page after it, and not for the one that is about to vanish. */
async function settle(): Promise<void> {
  await pause(BEGINS);
  const left = leaving + LEAVES - Date.now();
  if (left > 0) await pause(left);
}

/** What the person will say, and what they were told. */
const answers: unknown[] = [];
const said: string[] = [];
const saying =
  (otherwise: unknown) =>
  (text: unknown = ''): unknown => {
    said.push(String(text));
    return answers.length > 0 ? answers.shift() : otherwise;
  };
Object.entries({
  alert: (text: unknown = ''): void => void said.push(String(text)),
  confirm: saying(false),
  prompt: saying(null),
}).forEach(([name, value]) => {
  Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
});

const CHOOSE = /^[a-z]+:\/\/[^/]+\/~okeru\/choose$/u;
/** The window is told what the test has chosen, and gives it to the page as if the person had. All else goes there as before. */
async function choose(to: string, how: RequestInit): Promise<Response> {
  const body = isText(how.body) ? how.body : '';
  const chosen = await jsonIn(await ask(`${AT}/choose`, { method: 'POST', body }));
  return ask(to, { ...how, body: JSON.stringify({ ...tableIn(body), chosen }) });
}
globalThis.fetch = Object.assign(
  (to: RequestInfo | URL, how: RequestInit = {}): Promise<Response> =>
    typeof to === 'string' && CHOOSE.test(to) ? choose(to, how) : ask.call(globalThis, to, how),
  ask,
);

const isShown = (one: Element): boolean =>
  one.checkVisibility({ visibilityProperty: true }) && one.getClientRects().length > 0;
/** Waits until it is there, as a person would. */
async function find(
  selector: string,
  isIt: (one: HTMLElement) => boolean,
  until = Date.now() + LONGEST,
): Promise<HTMLElement> {
  const all = [...document.querySelectorAll<HTMLElement>(selector)];
  const one = all.find((found) => isShown(found) && isIt(found));
  if (one !== undefined) return one;
  if (Date.now() > until) {
    const texts = all.map((found) => `${isShown(found) ? '' : '(not shown) '}${found.innerText}`);
    throw new Error(
      all.length === 0
        ? `there is no ${selector}`
        : `${selector} is not as it is waited for: ${texts.join(' | ')}`,
    );
  }
  await pause(50);
  return find(selector, isIt, until);
}
const isFree = (one: HTMLElement): boolean => !one.matches(':disabled');

function press(on: Element, key: string): void {
  const event = { key, bubbles: true, cancelable: true, composed: true };
  const goesOn = on.dispatchEvent(new KeyboardEvent('keydown', event));
  // What the web view does by itself for a key of a person
  if (goesOn && key === 'Enter') {
    if (on instanceof HTMLInputElement) on.form?.requestSubmit();
    else if (on instanceof HTMLButtonElement || on instanceof HTMLAnchorElement) on.click();
  }
  on.dispatchEvent(new KeyboardEvent('keyup', event));
}
type Field = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;
const isField = (one: Element): one is Field => one.matches('input, select, textarea');
function fill(one: HTMLElement, text: string): void {
  one.focus();
  if (isField(one)) {
    // React looks whether the value was set through the element that it made
    Reflect.set(Object.getPrototypeOf(one), 'value', text, one);
  } else one.textContent = text;
  one.dispatchEvent(new InputEvent('input', { bubbles: true, data: text }));
  one.dispatchEvent(new Event('change', { bubbles: true }));
}

/** What comes now may take the page away, and with it the answer. */
type Acts = () => Promise<unknown>;
const commands = {
  async click(acts: Acts, selector: string): Promise<void> {
    const one = await find(selector, isFree);
    await acts();
    one.scrollIntoView({ block: 'center' });
    const event = { bubbles: true, cancelable: true, composed: true };
    one.dispatchEvent(new PointerEvent('pointerdown', event));
    one.dispatchEvent(new MouseEvent('mousedown', event));
    one.focus();
    one.dispatchEvent(new PointerEvent('pointerup', event));
    one.dispatchEvent(new MouseEvent('mouseup', event));
    one.click();
  },
  async fill(acts: Acts, selector: string, text: string): Promise<void> {
    const one = await find(selector, isFree);
    await acts();
    fill(one, text);
  },
  async press(acts: Acts, key: string): Promise<void> {
    await acts();
    press(document.activeElement ?? document.body, key);
  },
  async text(_: Acts, selector: string, has: string): Promise<string> {
    const one = await find(selector, ({ innerText }) => innerText.includes(has));
    return one.innerText;
  },
  answer(_: Acts, ...all: unknown[]): void {
    answers.push(...all);
  },
  said: (): string[] => said.splice(0),
  evaluate(_: Acts, source: string, ...given: unknown[]): unknown {
    // oxlint-disable-next-line no-new-func, typescript/no-implied-eval, typescript/no-unsafe-type-assertion, typescript/no-unsafe-call -- 試験の書き手の関数を、画面の中で動かす
    const made = new Function(`return (${source})`)() as (...all: unknown[]) => unknown;
    return made(...given);
  },
};

/** Those that may take the page away. */
const ACTS = new Set<Command['name']>(['click', 'fill', 'press']);

const isCommand = (value: unknown): value is Command => {
  const { number, name, given } = tableOf(value);
  return (
    Number.isSafeInteger(number) &&
    isText(name) &&
    Object.hasOwn(commands, name) &&
    Array.isArray(given)
  );
};

async function outcome({ number, name, given }: Command): Promise<Outcome> {
  try {
    const command: (acts: Acts, ...all: never[]) => unknown = commands[name];
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- 同じ版の ../test.ts が、その命令に合わせて渡す
    const value = await command(() => tell('acts', { number }), ...(given as never[]));
    if (ACTS.has(name)) await settle();
    return { value };
  } catch (error) {
    return { error: error instanceof Error ? error.message : String(error) };
  }
}
const tell = (what: string, body: unknown): Promise<Response> =>
  ask(`${AT}/${what}`, { method: 'POST', body: JSON.stringify(body) });
async function listen(): Promise<void> {
  const next = await tell('next', { id, load });
  if (next.status === 200) {
    const command = await jsonIn(next);
    if (!isCommand(command)) throw new TypeError('the test has sent a command of another form');
    // One that waits does not hold up the others
    void finish(command);
  }
  await listen();
}
async function finish(command: Command): Promise<void> {
  const result = await outcome(command);
  await tell('done', { number: command.number, ...result });
}
async function begin(): Promise<void> {
  try {
    await listen();
  } catch {
    // The test has ended, and with it the app
  }
}
if (document.readyState === 'loading')
  document.addEventListener('DOMContentLoaded', () => void begin(), { once: true });
else void begin();
