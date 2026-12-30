/** Several windows of one app: opening one at a place, sending a tab to it, and knowing where a dragged tab was let go. */
import { ask, ownId } from './ask';
import { GivenFile } from './files';
import { GivenFolder } from './folder';
import { arrivedIn, type Arrived, dropIn, type DroppedAt, listIn, textIn } from './given';

/** A window of the app. */
export type AppWindow = { id: string; title: string; isOwn: boolean };
/** Where it is, and how large the page in it: as `window.open()` has them. What is left out is as it was when such a window closed last. */
export type NewWindow = {
  left?: number;
  top?: number;
  width?: number;
  height?: number;
  /** For the page there, which gets it with `onSent()`: what JSON can hold, and files that the person gave to the page. */
  data?: unknown;
};
type Receiver = (data: unknown) => unknown;

/** Stands in the JSON where a file was, with its place in the list of the files. */
const MARK = 'okeru:file';
function packed(data: unknown): { data?: string; files: number[] } {
  const files: number[] = [];
  const text = JSON.stringify(data, (_, value: unknown) => {
    if (value instanceof GivenFile || value instanceof GivenFolder)
      return { [MARK]: files.push(value.number) - 1 };
    // One of the storage of the web view itself would arrive as nothing
    if (typeof FileSystemHandle !== 'undefined' && value instanceof FileSystemHandle)
      throw new DOMException('this folder cannot be sent to another window', 'DataCloneError');
    return value;
  }) as string | undefined;
  return text === undefined ? { files } : { data: text, files };
}
const unpacked = ({ data, files }: Arrived): unknown =>
  // oxlint-disable-next-line outside-data/read-with-model -- このアプリの別のページが送ったもの。形を知っているのは、受け取るページだけ
  JSON.parse(data, (_, value: unknown) => {
    if (typeof value !== 'object' || value === null || !(MARK in value)) return value;
    const file = files[Number(value[MARK])];
    if (file === undefined) return value;
    return file.isFolder === true ? new GivenFolder(file) : new GivenFile(file);
  });

let receiver: Receiver | undefined;
let isBusy = false;
/** One after the other, in the order in which they were sent. Whoever sent it hears that it is there only after `receiver`. */
async function takeAll(): Promise<void> {
  if (receiver === undefined || isBusy) return;
  isBusy = true;
  try {
    const arrived = await arrivedIn(await ask('take'));
    if (arrived === null) return;
    let failure: string | null = null;
    try {
      await receiver(unpacked(arrived));
    } catch (error) {
      failure = String(error).slice(0, 1000);
      reportError(error);
    }
    await ask(`took/${String(arrived.number)}`, JSON.stringify(failure));
  } finally {
    isBusy = false;
  }
  await takeAll();
}
/** The window says it when something has come. */
export const okeruSent = (): void => void takeAll();

const listeners = new Set<(windows: AppWindow[]) => void>();
/** The window says it when one has opened or closed, or has another title. */
export function okeruWindows(): void {
  if (listeners.size === 0) return;
  void (async () => {
    const all = await windows.appWindows();
    listeners.forEach((listener) => listener(all));
  })();
}

export const windows = {
  windowId: (): string => ownId,
  async openWindow(address: string, { data, ...place }: NewWindow = {}): Promise<string> {
    const { href } = new URL(address, document.baseURI);
    return textIn(await ask('open', JSON.stringify({ address: href, place, ...packed(data) })));
  },
  async appWindows(): Promise<AppWindow[]> {
    return listIn(await ask('windows'));
  },
  async sendToWindow(id: string, data: unknown): Promise<void> {
    await ask('send', JSON.stringify({ to: id, ...packed(data ?? null) }));
  },
  onSent(wanted: Receiver): () => void {
    receiver = wanted;
    void takeAll();
    return () => {
      if (receiver === wanted) receiver = undefined;
    };
  },
  onWindowsChanged(listener: (windows: AppWindow[]) => void): () => void {
    listeners.add(listener);
    return () => void listeners.delete(listener);
  },
  async droppedAt(event: DragEvent): Promise<DroppedAt | undefined> {
    // Somebody has taken it, such as another window of the app
    if ((event.dataTransfer?.dropEffect ?? 'none') !== 'none') return undefined;
    return dropIn(await ask('dropped'));
  },
};
