/** `@okeru/mobile/page`: for the page of an app. */

/** Which app the page is in: that for iPhone and iPad (`ios`) or that for Android. `undefined` in a browser. */
export function appSystem(): 'ios' | 'android' | undefined {
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- page.ts puts it there
  return (globalThis as { okeruApp?: 'ios' | 'android' }).okeruApp;
}

type SignIn = (address: string, scheme: string) => Promise<unknown>;

/**
 * Shows the page of a service that the person signs in on, over the app, in the browser of the device. Many services, such as Google,
 * refuse to be shown in the page itself. Gives the link that the service ends with, or `undefined` when the person closed it.
 *
 * @param address where the service begins, with `https`
 * @param back how that link begins, such as `io.example.app://signed-in`: the id of the app, in small letters, and any words
 */
export async function signInAt(address: string, back: string): Promise<string | undefined> {
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- page.ts puts it there
  const { okeruSignIn } = globalThis as { okeruSignIn?: SignIn };
  if (okeruSignIn === undefined)
    throw new Error(
      'signInAt() works only in the app. In a browser, lead the person to the address',
    );
  if (!/^https?:\/\//iu.test(address))
    throw new TypeError(`${address} is no address of a page for signing in, such as https://…`);
  const [, scheme = ''] = /^([a-z][a-z\d.+-]*):/iu.exec(back) ?? [];
  if (scheme === '' || /^https?$/iu.test(scheme))
    throw new TypeError(
      `${back} does not lead back into the app. Take one that begins with its id, such as io.example.app://signed-in`,
    );
  const link = await okeruSignIn(address, scheme.toLowerCase());
  return typeof link === 'string' ? link : undefined;
}
