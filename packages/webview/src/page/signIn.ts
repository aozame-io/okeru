/** Signing in at a service, in the browser of the person (`host/src/window/signing.rs`). */
import { schemeOf } from '../../../core/src/signIn';
import { ask } from './ask';

let waiting: ((link: string | undefined) => void) | undefined;

/** The window has got the link, or another window of the app signs in now. */
export function okeruSignedIn(link: string | null): void {
  waiting?.(link ?? undefined);
  waiting = undefined;
}
export async function signInAt(address: string, back: string): Promise<string | undefined> {
  schemeOf(address, back);
  // The person has begun anew, as after closing the page in the browser, of which nobody is told
  okeruSignedIn(null);
  const { promise, resolve } = Promise.withResolvers<string | undefined>();
  waiting = resolve;
  await ask('signin', JSON.stringify({ address, back }));
  return promise;
}
