/**
 * The service worker for development. A build that was tried on the same address (localhost:5173) leaves its worker
 * behind, which goes on showing the old app. The browser looks for a new worker each time a page opens, finds this one,
 * and is rid of both.
 */
export const cleanupSource = `addEventListener('install', () => skipWaiting());
addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const prefix = 'okeru:' + registration.scope + ':';
    const names = await caches.keys();
    await Promise.all(names.filter((name) => name.startsWith(prefix)).map((name) => caches.delete(name)));
    await registration.unregister();
    const pages = await clients.matchAll({ type: 'window' });
    await Promise.all(pages.map((page) => page.navigate(page.url)));
  })());
});
`;
