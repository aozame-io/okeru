/** `Notification` for a Mac, whose web view has none (`host/src/notified.rs`). */
import { ask, askAndWait } from './ask';

type Options = { body?: string; tag?: string; data?: unknown; silent?: boolean | null };
type Listener = ((event: Event) => void) | null;
const shown = new Map<string, Notice>();
let count = 0;
const has = (text: string): NotificationPermission =>
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- 同じ版の窓が書いた答え
  JSON.parse(text) as NotificationPermission;

export class Notice extends EventTarget {
  static get permission(): NotificationPermission {
    return has(askAndWait('maynotify', ''));
  }
  static async requestPermission(
    then?: (permission: NotificationPermission) => void,
  ): Promise<NotificationPermission> {
    const answer = await ask('asktonotify');
    const permission = has(await answer.text());
    then?.(permission);
    return permission;
  }
  readonly title: string;
  readonly body: string;
  readonly tag: string;
  readonly data: unknown;
  onclick: Listener = null;
  onclose: Listener = null;
  onerror: Listener = null;
  onshow: Listener = null;
  readonly #id: string;
  constructor(title: string, { body = '', tag = '', data = null, silent }: Options = {}) {
    super();
    this.title = title;
    this.body = body;
    this.tag = tag;
    this.data = data;
    count += 1;
    // One with the same tag takes the place of the one before
    this.#id = tag === '' ? `n${String(count)}` : `t${encodeURIComponent(tag)}`;
    shown.set(this.#id, this);
    void this.#show(silent === true);
  }
  async #show(silent: boolean): Promise<void> {
    const { title, body } = this;
    let isShown = false;
    try {
      const answer = await ask('notify', JSON.stringify({ id: this.#id, title, body, silent }));
      isShown = (await answer.json()) === true;
    } finally {
      this.tell(isShown ? 'show' : 'error');
    }
  }
  tell(type: 'click' | 'close' | 'error' | 'show'): void {
    const event = new Event(type);
    this.dispatchEvent(event);
    this[`on${type}`]?.(event);
  }
  close(): void {
    shown.delete(this.#id);
    void ask('unnotify', this.#id);
    this.tell('close');
  }
}
/** The window says it when the person has clicked on one. */
export const okeruNotified = (id: string): void => shown.get(id)?.tell('click');
