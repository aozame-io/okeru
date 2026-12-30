/** `signInAt()`, which the windows and the apps for phones have alike. Runs in the page. */

/** What the link begins with that leads back, in small letters. What cannot lead anywhere is an error. */
export function schemeOf(address: string, back: string): string {
  if (!/^https?:\/\//iu.test(address))
    throw new TypeError(`${address} is no address of a page for signing in, such as https://…`);
  const [, scheme = ''] = /^([a-z][a-z\d.+-]*):/iu.exec(back) ?? [];
  if (scheme === '' || /^https?$/iu.test(scheme))
    throw new TypeError(
      `${back} does not lead back into the app. Take one that begins with its id, such as io.example.app://signed-in`,
    );
  return scheme.toLowerCase();
}
