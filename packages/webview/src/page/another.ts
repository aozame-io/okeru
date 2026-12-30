/**
 * Another window for a page of the app, or the browser for one of the web. The page asks its window for these itself, for the window
 * knows then that it was the page: what the web view tells may come from a frame in it, and counts only when the person has clicked
 * (`host/src/window/leaving.rs`). Besides, the web view of Windows does not pass on what else the page asks for while it tells the window.
 */
import { ask, system } from './ask';
import { placeIn } from './bounds';

const HERE = new Set(['_self', '_parent', '_top']);
/** Whether what has this target comes into a window that is not there yet. */
function isElsewhere(target: string): boolean {
  if (target === '' || target.toLowerCase() === '_blank') return true;
  if (HERE.has(target.toLowerCase())) return false;
  const frames = [...document.querySelectorAll('iframe')];
  return !frames.some(({ name }) => name === target);
}
/** The web view itself is better at all others, such as `blob:`. */
const isPage = ({ protocol }: { protocol: string }): boolean =>
  protocol === location.protocol || /^(?:https?|mailto):$/u.test(protocol);
const show = (address: string, features = ''): void =>
  void ask('visit', JSON.stringify({ address, place: placeIn(features) }));

export const openingElsewhere =
  (open: typeof globalThis.open) =>
  (url: string | URL = '', target = '', features = ''): Window | null => {
    const address = new URL(url, document.baseURI);
    if (String(url) === '' || !isPage(address) || !isElsewhere(target))
      return open(url, target, features);
    show(address.href, features);
    return null;
  };

type Link = HTMLAnchorElement | HTMLAreaElement;
const isLink = (one: unknown): one is Link =>
  one instanceof HTMLAnchorElement || one instanceof HTMLAreaElement;
/** What was held while it was clicked. */
type Held = Pick<MouseEvent, 'altKey' | 'button' | 'ctrlKey' | 'shiftKey'>;
const NOTHING: Held = { altKey: false, button: 0, ctrlKey: false, shiftKey: false };
const baseTarget = (): string =>
  document.querySelector<HTMLBaseElement>('base[target]')?.target ?? '';
const isOwn = ({ protocol, host }: { protocol: string; host: string }): boolean =>
  protocol === location.protocol && host === location.host;
function leadsElsewhere(link: Link, held: Held): boolean {
  if (link.href === '' || link.hasAttribute('download') || link.isContentEditable) return false;
  if (!isPage(link) || held.altKey || held.button > 1) return false;
  if (held.button === 1 || held.ctrlKey || held.shiftKey) return true;
  const target = link.target || baseTarget();
  // The window itself shows no other site
  if (target === '' || HERE.has(target.toLowerCase())) return !isOwn(link);
  return isElsewhere(target);
}
/** For a link that is on no page, which tells nobody that it was clicked. */
export function showsElsewhere(link: HTMLAnchorElement): boolean {
  const shows = !link.isConnected && leadsElsewhere(link, NOTHING);
  if (shows) show(link.href);
  return shows;
}
function onLink(event: Event): void {
  if (!(event instanceof MouseEvent)) return;
  // A click of the person reaches the window by way of the web view, too. That of Linux would have begun to go there by then
  if (system === 'macos' && event.isTrusted) return;
  // The target of the event is not the link when that is in a part of the page that is closed off
  const link = event.composedPath().find(isLink);
  if (event.defaultPrevented || link === undefined || !leadsElsewhere(link, event)) return;
  event.preventDefault();
  show(link.href);
}
/** Where a form leads that opens another window. The window there gets no more than the address, as a browser does it with `get`. */
function fromForm(form: HTMLFormElement, by: HTMLElement | null = null): string | undefined {
  const said = (name: string): string | null =>
    by?.getAttribute(`form${name}`) ?? form.getAttribute(name);
  const target = said('target') ?? baseTarget();
  const to = new URL(said('action') ?? '', document.baseURI);
  if (target === '' || !isElsewhere(target) || !isPage(to)) return undefined;
  if ((said('method') ?? 'get').toLowerCase() === 'get') {
    const fields = [...new FormData(form, by)].map(([name, value]) => [
      name,
      typeof value === 'string' ? value : value.name,
    ]);
    to.search = String(new URLSearchParams(fields));
  }
  return to.href;
}
function onSubmit(event: Event): void {
  if (!(event instanceof SubmitEvent) || !(event.target instanceof HTMLFormElement)) return;
  const address = event.defaultPrevented ? undefined : fromForm(event.target, event.submitter);
  if (address === undefined) return;
  event.preventDefault();
  show(address);
}
/** The page goes to another site by itself, as with `location.href`. */
function onLeave(event: Event): void {
  const { destination } = event as Event & { destination?: { url: string } };
  if (event.defaultPrevented || !event.cancelable || destination === undefined) return;
  const to = new URL(destination.url);
  if (isOwn(to) || !isPage(to)) return;
  event.preventDefault();
  show(to.href);
}
/** The app may have listeners here, too, and each of them can keep it from opening. */
function listenLast(on: EventTarget, kind: string, listener: (event: Event) => void): void {
  const last = (): void => {
    on.removeEventListener(kind, listener);
    on.addEventListener(kind, listener);
  };
  on.addEventListener(kind, last, true);
}
export function listenForLeaving(): void {
  // The second one is with the wheel
  ['click', 'auxclick'].forEach((kind) => listenLast(globalThis, kind, onLink));
  listenLast(globalThis, 'submit', onSubmit);
  // `submit()` tells nobody of it
  // oxlint-disable-next-line typescript/unbound-method -- it is called with the form
  const { submit } = HTMLFormElement.prototype;
  HTMLFormElement.prototype.submit = function onOwnSubmit(this: HTMLFormElement): void {
    const address = fromForm(this);
    if (address === undefined) submit.call(this);
    else show(address);
  };
  // Only on Linux does the web view not tell the window whether it is the page that goes or a frame in it. An old one has no `navigation`
  const { navigation } = globalThis as { navigation?: EventTarget };
  if (system === 'linux' && navigation !== undefined) listenLast(navigation, 'navigate', onLeave);
}
