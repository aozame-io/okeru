/**
 * Another window for a page of the app, or the browser for one of the web. On Windows the page asks its window for these itself: while the
 * web view tells the window in its own way, it does not pass on what else the page asks for.
 */
import { ask } from './ask';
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
  protocol === location.protocol || /^https?:$/u.test(protocol);
const show = (address: string, features = ''): void =>
  void ask('visit', JSON.stringify({ address, place: placeIn(features) }));

/** `open()` for Windows. */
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
function leadsElsewhere(link: Link, held: Held): boolean {
  if (link.href === '' || link.hasAttribute('download') || link.isContentEditable) return false;
  if (!isPage(link) || held.altKey || held.button > 1) return false;
  if (held.button === 1 || held.ctrlKey || held.shiftKey) return true;
  const target =
    link.target || (document.querySelector<HTMLBaseElement>('base[target]')?.target ?? '');
  return target !== '' && isElsewhere(target);
}
/** For a link that is on no page, which tells nobody that it was clicked. */
export function showsElsewhere(link: HTMLAnchorElement): boolean {
  const shows = !link.isConnected && leadsElsewhere(link, NOTHING);
  if (shows) show(link.href);
  return shows;
}
function onLink(event: Event): void {
  if (!(event instanceof MouseEvent)) return;
  // The target of the event is not the link when that is in a part of the page that is closed off
  const link = event.composedPath().find(isLink);
  if (event.defaultPrevented || link === undefined || !leadsElsewhere(link, event)) return;
  event.preventDefault();
  show(link.href);
}
/** For the links on the page. The app may have listeners here, too, and each of them can keep the link from opening. */
export function listenLast(kind: string): void {
  const last = (): void => {
    removeEventListener(kind, onLink);
    addEventListener(kind, onLink);
  };
  addEventListener(kind, last, true);
}
