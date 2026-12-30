/** Shows a notification from the page, without a server. */
import type { NoticeMessage } from '../push/message';
import { type PushState, startWorker, whyNot } from './push';
import { appWindow } from './window';

export type { NoticeMessage } from '../push/message';
export type NotifyOptions = NoticeMessage & {
  /** Not before this time. Only a window of `@okeru/webview` can do that. */
  at?: Date;
};

const at = (address: string): string => new URL(address, location.origin).href;

/**
 * Shows a notification, while the app is open. The person is asked first if they were not yet, which browsers only
 * allow right after a press. Says 'on' when it is shown, and otherwise why not: 'off' when nobody was asked.
 */
export async function notify(message: NotifyOptions): Promise<PushState> {
  const inWindow = appWindow();
  if (inWindow !== undefined) return (await inWindow.notify?.(message)) ?? 'unsupported';
  // Of an iPhone, only an installed app has it
  if (!('Notification' in globalThis && 'serviceWorker' in navigator)) return whyNot();
  const { title, open, badge, buttons = [], at: time, ...options } = message;
  if (time !== undefined && time.getTime() > Date.now()) return 'unsupported';
  const mayAsk = Notification.permission === 'default' && navigator.userActivation.isActive;
  const permission = mayAsk ? await Notification.requestPermission() : Notification.permission;
  if (permission !== 'granted') return permission === 'denied' ? 'refused' : 'off';
  // `new Notification()` does not exist on Android, and a press on it is lost when the page is gone
  const worker = await startWorker();
  const data = {
    okeru: {
      navigate: at(open ?? worker.scope),
      actions: Object.fromEntries(buttons.map((button, place) => [place, at(button.open)])),
    },
  };
  const actions = buttons.map((button, place) => ({ action: String(place), title: button.title }));
  const all = { ...options, actions, data };
  await worker.showNotification(title, all);
  if (badge === undefined) return 'on';
  try {
    await navigator.setAppBadge(badge);
  } catch {
    // Not every system has badges
  }
  return 'on';
}

/** Takes away the notifications with this tag, also those that a server sent, and one that waits for its time. */
export async function closeNotice(tag: string): Promise<void> {
  const inWindow = appWindow();
  if (inWindow !== undefined) {
    await inWindow.closeNotice?.(tag);
    return;
  }
  if (!('serviceWorker' in navigator)) return;
  const worker = await navigator.serviceWorker.getRegistration();
  const shown = (await worker?.getNotifications({ tag })) ?? [];
  shown.forEach((one) => {
    one.close();
  });
}
