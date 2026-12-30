/** `notify()` of `@okeru/pwa` in a window, where the system shows them and not the web view (`host/src/notices.rs`). */
import type { Brand } from 'valibot';

import { jsonIn } from '../../../core/src/shape';
import type { NotifyOptions } from '../../../pwa/src/page/notify';
import { ask } from './ask';
import { appFetch } from './fetch';
import { wrong } from './given';

/** As wide as Windows shows it at most, in the dots of a screen that has two for one. */
const WIDEST = 728;

/** By which the window knows a picture that it keeps for a notification. */
type PictureNumber = number & Brand<'PictureNumber'>;
async function pictureNumberIn(answer: Response): Promise<PictureNumber> {
  const number = await jsonIn(answer);
  if (!Number.isSafeInteger(number)) throw wrong();
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- it was looked at just now
  return number as PictureNumber;
}
const NOTICE_STATES = ['on', 'refused'] as const;
type NoticeState = (typeof NOTICE_STATES)[number];
async function noticeStateIn(answer: Response): Promise<NoticeState> {
  const said = await jsonIn(answer);
  const state = NOTICE_STATES.find((word) => word === said);
  if (state === undefined) throw wrong();
  return state;
}
/** The systems read it from a file, and not all of them know the kinds of pictures that the web has. */
async function lentBy(address: string): Promise<string | undefined> {
  try {
    const answer = await appFetch(address);
    return answer.ok ? URL.createObjectURL(await answer.blob()) : undefined;
  } catch {
    // The app has not named this one, and it may let the page in all the same
    return undefined;
  }
}
async function pictureAt(address: string): Promise<PictureNumber> {
  const { origin, href } = new URL(address, location.href);
  const image = new Image();
  image.crossOrigin = 'anonymous';
  // Of the server of the app, which need not let the page in
  const lent = origin === location.origin ? undefined : await lentBy(href);
  image.src = lent ?? href;
  try {
    await image.decode();
  } finally {
    if (lent !== undefined) URL.revokeObjectURL(lent);
  }
  const { naturalWidth, naturalHeight } = image;
  const scale = Math.min(1, WIDEST / naturalWidth);
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(naturalWidth * scale));
  canvas.height = Math.max(1, Math.round(naturalHeight * scale));
  canvas.getContext('2d')?.drawImage(image, 0, 0, canvas.width, canvas.height);
  const { promise, resolve } = Promise.withResolvers<Blob | null>();
  canvas.toBlob(resolve, 'image/png');
  const dots = await promise;
  if (dots === null) throw new Error('there are no dots');
  return pictureNumberIn(await ask('noticepicture', await dots.arrayBuffer()));
}
/** As in a browser, the text is shown all the same when the picture cannot be had. */
async function picture(address: string | undefined): Promise<PictureNumber | null> {
  if (address === undefined) return null;
  try {
    return await pictureAt(address);
  } catch (error) {
    console.warn(`okeru: the notification is shown without ${address}`, error);
    return null;
  }
}

/** Where it is in the app. */
function placeOf(address: string): string {
  const { origin, pathname, search, hash } = new URL(address, location.href);
  if (origin !== location.origin)
    throw new TypeError(`okeru: a notification opens a page of the app, and not ${address}`);
  return pathname + search + hash;
}
/** Those without a tag are all shown, each with a name of its own. */
const idOf = (tag: string | undefined): string =>
  tag === undefined || tag === '' ? `n${crypto.randomUUID()}` : `t${encodeURIComponent(tag)}`;

export async function notify(options: NotifyOptions): Promise<NoticeState> {
  const { title, body = '', open, icon, image, badge, tag, silent = false } = options;
  const { buttons = [], at } = options;
  const [small, large] = await Promise.all([picture(icon), picture(image)]);
  const notice = {
    id: idOf(tag),
    title,
    body,
    silent,
    open: open === undefined ? null : placeOf(open),
    icon: small,
    image: large,
    buttons: buttons.map((button) => ({ title: button.title, open: placeOf(button.open) })),
    at: at === undefined ? null : Math.max(0, at.getTime()),
  };
  const state = await noticeStateIn(await ask('notice', JSON.stringify(notice)));
  if (state === 'on' && badge !== undefined) {
    try {
      await navigator.setAppBadge(badge);
    } catch {
      // The app may not say that it uses it
    }
  }
  return state;
}
export async function closeNotice(tag: string): Promise<void> {
  await ask('unnotice', idOf(tag));
}
