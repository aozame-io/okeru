import { pressed, pushed } from '../worker/push';
/**
 * The worker of the development server of Vite, for an app with a key for notifications. It shows what is pushed, and
 * keeps no files, so that every change is seen at once.
 */
import { type Pressed, type Pushed, worker } from '../worker/shared';

const PREFIX = `okeru:${worker.registration.scope}:`;

/** A build that was tried at this address may have left its files, and a page that is made of them. */
async function clear(): Promise<void> {
  const names = await caches.keys();
  const old = names.filter((name) => name.startsWith(PREFIX));
  await Promise.all(old.map((name) => caches.delete(name)));
  await worker.clients.claim();
  if (old.length === 0) return;
  const pages = await worker.clients.matchAll({ type: 'window' });
  await Promise.all(pages.map((page) => page.navigate(page.url)));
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
