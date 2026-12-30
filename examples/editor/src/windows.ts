/** タブを、隣の欄やほかのウィンドウに移す。ウィンドウの間は、ドラッグでは名前だけを運び、中身は okeru で送る */
import type { DragMove, DragTransfer } from '@najimu/ui/react';
import {
  appWindows,
  droppedAt,
  onSent,
  openWindow,
  sendToWindow,
  windowId,
} from '@okeru/webview/page';

import * as desk from './desk';
import { PART } from './kept';

/** 同じファイルを 2 つの欄に出せるので、タブの名前には欄の番号も付ける */
export const idOf = (group: number, path: string): string => `${group}:${path}`;
export const pathOf = (tab: string): string => tab.slice(tab.indexOf(':') + 1);
const groupOf = (tab: string): number => Number(tab.slice(0, tab.indexOf(':')));
export const listOf = (group: number): string => `tabs-${group}`;
const spotOf = ({ list, index }: DragMove['to']): desk.Spot => ({
  group: Number(list.slice('tabs-'.length)),
  index,
});

/** ウィンドウの間で送るもの: タブそのものか、「そのタブをください」 */
type Message = { tab: desk.Carried; to?: desk.Spot } | { wants: string; by: string; to: desk.Spot };
/** ドラッグで運ぶもの */
type Dragged = { tab: string; from: string };

const MOVING = 'タブを移せませんでした';
const giveTab = (tab: string, hand: (own: desk.Carried) => Promise<unknown>): Promise<void> =>
  desk.give(groupOf(tab), pathOf(tab), hand);
const open = (tab: string, place: { left?: number; top?: number } = {}): Promise<void> =>
  desk.trying(MOVING, () =>
    giveTab(tab, (own) =>
      openWindow(`${location.pathname}${PART}`, {
        width: 800,
        height: 600,
        ...place,
        data: { tab: own } satisfies Message,
      }),
    ),
  );

export const onMove = ({ ids: [tab], to }: DragMove): void => {
  if (tab !== undefined) desk.moveTab(pathOf(tab), groupOf(tab), spotOf(to));
};
export const transfer: DragTransfer = {
  type: 'application/x-okeru-editor-tab',
  data: ([tab = '']) => JSON.stringify({ tab, from: windowId() ?? '' } satisfies Dragged),
  onReceive({ data, to }) {
    void desk.trying(MOVING, async () => {
      const { tab, from } = JSON.parse(data) as Dragged;
      const by = windowId();
      if (to === undefined || by === undefined) return;
      await sendToWindow(from, { wants: tab, by, to: spotOf(to) } satisfies Message);
    });
  },
  onEnd(event, [tab]) {
    // ほかの await より先に聞く
    const place = droppedAt(event);
    void desk.trying(MOVING, async () => {
      const at = await place;
      if (at !== undefined && tab !== undefined) await open(tab, at);
    });
  },
  onNewWindow: ([tab]) => void (tab !== undefined && open(tab)),
};

function shownTab(): string | undefined {
  const path = desk.shown()?.path;
  return path === undefined ? undefined : idOf(desk.get().focused, path);
}
export async function toNewWindow(): Promise<void> {
  const tab = shownTab();
  if (tab !== undefined) await open(tab);
}
/** 1 つしか無いときは、そこへ。いくつもあるときは、番号の順で次へ */
export const toOtherWindow = (): Promise<void> =>
  desk.trying(MOVING, async () => {
    const tab = shownTab();
    const all = await appWindows();
    const own = all.findIndex(({ isOwn }) => isOwn);
    const next = all[(own + 1) % all.length];
    if (tab === undefined) return;
    if (next === undefined || next.isOwn) throw new Error('ほかのウィンドウがありません');
    await giveTab(tab, (one) => sendToWindow(next.id, { tab: one } satisfies Message));
  });

onSent(async (data) => {
  const message = data as Message;
  if ('tab' in message) return desk.take(message.tab, message.to);
  const { wants, by, to } = message;
  return giveTab(wants, (tab) => sendToWindow(by, { tab, to } satisfies Message));
});

/**
 * Mac と Linux の WebView（WebKit）は、ドラッグのあとの 1 回目に pointerdown を出さず、mousedown だけを出す。Najimu は pointerdown で
 * タブをつかめるようにするので、出なかったときだけ代わりに出す。Najimu で直ったら消す。
 */
let isPressed = false;
window.addEventListener('pointerdown', () => (isPressed = true), true);
window.addEventListener(
  'mousedown',
  (event) => {
    if (!isPressed) {
      const { button, buttons, clientX, clientY } = event;
      const same = { button, buttons, clientX, clientY, pointerType: 'mouse', pointerId: 1 };
      event.target?.dispatchEvent(
        new PointerEvent('pointerdown', { ...same, bubbles: true, cancelable: true }),
      );
    }
    isPressed = false;
  },
  true,
);
