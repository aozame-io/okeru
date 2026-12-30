/** What a browser says about where it is reached. Anyone can send it to the server, so nothing in it is believed. */
import type { Brand } from 'valibot';

import { isText, tableOf } from '../../../core/src/shape';
import { fromText } from './bytes';
import { PUBLIC_LENGTH } from './key';
import { isWindow } from './queue';

/** Where the push service of a browser takes the messages for it. */
export type Endpoint = string & Brand<'Endpoint'>;

/** One browser, or one app on a desktop, that notifications can be sent to. It is plain JSON, to be kept in any database. */
export type PushDevice = {
  /** Different for every browser, so it can be the key in a table. */
  endpoint: string;
  keys: { p256dh: string; auth: string };
};

/**
 * The push services there are: Google (Chrome, Edge on Android and most others), Mozilla, Microsoft and Apple. The server
 * calls the address a browser gives, so without this list anybody could make it call one inside its own network.
 */
const SERVICES = [
  'fcm.googleapis.com',
  'push.services.mozilla.com',
  'notify.windows.com',
  'push.apple.com',
];
const LONGEST = 2048;

export function endpointIn(value: unknown): Endpoint | undefined {
  if (!isText(value) || value.length > LONGEST || !URL.canParse(value)) return undefined;
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- it was looked at here
  if (isWindow(value)) return value as Endpoint;
  const { protocol, hostname, port, username } = new URL(value);
  const known = SERVICES.some((name) => hostname === name || hostname.endsWith(`.${name}`));
  if (!known || protocol !== 'https:' || port !== '' || username !== '') return undefined;
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- it was looked at here
  return value as Endpoint;
}

export function deviceIn(value: unknown): PushDevice | undefined {
  const { endpoint, keys } = tableOf(value);
  const { p256dh, auth } = tableOf(keys);
  const at = endpointIn(endpoint);
  // It asks for its notifications itself, so there is nothing to lock them with
  if (at !== undefined && isWindow(at)) return { endpoint: at, keys: { p256dh: '', auth: '' } };
  if (at === undefined || !isText(p256dh) || !isText(auth)) return undefined;
  if (fromText(p256dh, PUBLIC_LENGTH) === undefined || fromText(auth, 16) === undefined)
    return undefined;
  return { endpoint: at, keys: { p256dh, auth } };
}
