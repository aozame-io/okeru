/**
 * Shows the notifications a server pushes. They are written in the form of Declarative Web Push, which Safari shows by
 * itself, so that a server sends the same to every browser.
 */
import { type Pressed, type Pushed, scope, worker } from './shared';

type Notice = {
  title: string;
  /** The address that is opened by a press on the notification. */
  navigate: string;
  app_badge?: string | number;
  actions?: { action: string; title: string; navigate?: string }[];
  [other: string]: unknown;
};
type Opens = { okeru: { navigate: string; actions: Record<string, string> } };

function read(text: string | undefined): Notice | undefined {
  try {
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- what is used of it is looked at below
    const message = JSON.parse(text ?? '') as {
      web_push?: unknown;
      app_badge?: string | number;
      notification?: Partial<Notice>;
    };
    const { title, navigate } = message.notification ?? {};
    if (message.web_push !== 8030 || title === undefined || navigate === undefined)
      return undefined;
    const badge = message.notification?.app_badge ?? message.app_badge;
    return {
      ...message.notification,
      title,
      navigate,
      ...(badge === undefined ? {} : { app_badge: badge }),
    };
  } catch {
    return undefined;
  }
}

export async function pushed({ data, notification }: Pushed): Promise<void> {
  if (notification !== undefined && notification !== null) return;
  const notice = read(data?.text());
  // Another form is for the app's own code (addToWorker)
  if (notice === undefined) return;
  const { title, navigate, app_badge: badge, actions = [], ...options } = notice;
  const opens: Opens = {
    okeru: {
      navigate,
      actions: Object.fromEntries(
        actions.map((one) => [one.action, one.navigate ?? navigate] as const),
      ),
    },
  };
  await worker.registration.showNotification(title, { ...options, actions, data: opens });
  if (badge === undefined) return;
  try {
    await navigator.setAppBadge(Number(badge));
  } catch {
    // Not every system has badges
  }
}

export async function pressed({ action, notification }: Pressed): Promise<void> {
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- it is only read when it is ours
  const opens = (notification.data as Partial<Opens> | null)?.okeru;
  if (opens === undefined) return;
  notification.close();
  const { href } = new URL(opens.actions[action] ?? opens.navigate, scope);
  const open = await worker.clients.matchAll({ type: 'window', includeUncontrolled: true });
  const there = open.find(({ url }) => url === href);
  // A window with another page in it is left alone: something may be half written there
  await (there === undefined ? worker.clients.openWindow(href) : there.focus());
}
