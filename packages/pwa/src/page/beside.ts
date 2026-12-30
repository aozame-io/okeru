/** Where the worker is. It lies beside the manifest, in the root of the app, which may be in a folder of the site. */
export function besideManifest(): string {
  const link = document.querySelector<HTMLLinkElement>('link[rel="manifest"]');
  const at = new URL('sw.js', link?.href ?? new URL('/', location.href));
  return at.origin === location.origin ? at.href : '/sw.js';
}
