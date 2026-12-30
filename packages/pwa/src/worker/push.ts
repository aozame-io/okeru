/**
 * Shows the notifications a server pushes. They are written in the form of Declarative Web Push, which Safari shows by
 * itself, so that a server sends the same to every browser.
 */
import { isText, tableIn, tableOf } from '../../../core/src/shape';
import { type Pressed, type Pushed, scope, worker } from './shared';

type Action = { action: string; title: string; navigate?: unknown };
type Notice = {
  title: string;
  /** The address that is opened by a press on the notification. */
  navigate: string;
  app_badge?: unknown;
  actions: Action[];
  [other: string]: unknown;
};
type Opens = { okeru: { navigate: string; actions: Record<string, string> } };

const isAddress = (value: unknown): value is string => isText(value) && URL.canParse(value, scope);

/** One without what it needs would keep the whole notification from being shown. */
const isAction = (value: unknown): value is Action => {
  const { action, title } = tableOf(value);
  return isText(action) && isText(title);
};

/** Whoever has the keys of the server wrote it, and it is no message of this form when one of its parts is missing. */
function read(text: string | undefined): Notice | undefined {
  const message = tableIn(text);
  const notice = tableOf(message['notification']);
  const { title, navigate, actions } = notice;
  if (message['web_push'] !== 8030) return undefined;
  if (!isText(title) || !isAddress(navigate)) {
    // Safari shows none either
    console.warn('okeru: a push needs a title and an address (navigate)');
    return undefined;
  }
  return {
    ...notice,
    title,
    navigate,
    actions: Array.isArray(actions) ? actions.filter(isAction) : [],
    app_badge: notice['app_badge'] ?? message['app_badge'],
  };
}

export async function pushed({ data, notification }: Pushed): Promise<void> {
  if (notification !== undefined && notification !== null) return;
  const notice = read(data?.text());
  // Another form is for the app's own code (addToWorker)
  if (notice === undefined) return;
  const { title, navigate, app_badge: badge, actions, ...options } = notice;
  const opens: Opens = {
    okeru: {
      navigate,
      actions: Object.fromEntries(
        actions.map(
          (one) => [one.action, isAddress(one.navigate) ? one.navigate : navigate] as const,
        ),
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
  // Those of the app's own code have other data
  const { navigate, actions } = tableOf(tableOf(notification.data)['okeru']);
  if (!isText(navigate)) return;
  notification.close();
  const chosen = tableOf(actions)[action];
  const { href } = new URL(isText(chosen) ? chosen : navigate, scope);
  const open = await worker.clients.matchAll({ type: 'window', includeUncontrolled: true });
  const there = open.find(({ url }) => url === href);
  // A window with another page in it is left alone: something may be half written there
  await (there === undefined ? worker.clients.openWindow(href) : there.focus());
}
