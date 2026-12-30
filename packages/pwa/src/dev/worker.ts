import { pressed, pushed } from '../worker/push';
/**
 * The worker of a development server: that of Vite and Nuxt, and what `okeru clean` writes for others. It is the one of `cleanup.ts` until the person has allowed notifications,
 * and then stays to show them. It keeps no files, so that every change is seen at once.
 */
import { type Pressed, type Pushed, worker } from '../worker/shared';

const PREFIX = `okeru:${worker.registration.scope}:`;

/** A build that was tried at this address may have left its files, and a page that is made of them. */
async function clear(): Promise<void> {
  const names = await caches.keys();
  const old = names.filter((name) => name.startsWith(PREFIX));
  await Promise.all(old.map((name) => caches.delete(name)));
  const stays = Notification.permission === 'granted';
  await (stays ? worker.clients.claim() : worker.registration.unregister());
  if (stays && old.length === 0) return;
  const pages = await worker.clients.matchAll({ type: 'window' });
  // Not waited for: the pages wait until this worker is active
  pages.forEach((page) => void page.navigate(page.url));
}

worker.addEventListener('install', (event) => {
  event.waitUntil(worker.skipWaiting());
});
worker.addEventListener('activate', (event) => {
  event.waitUntil(clear());
});
worker.addEventListener('push', (event: Pushed) => {
  event.waitUntil(pushed(event));
});
worker.addEventListener('notificationclick', (event: Pressed) => {
  event.waitUntil(pressed(event));
});
