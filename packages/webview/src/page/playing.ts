/**
 * Videos and sounds of the app on Linux. The part of WebKitGTK that plays them does not know the address `app:`
 * (https://bugs.webkit.org/show_bug.cgi?id=146351, mended in December 2026), so each ends in an error. The page then reads the file and
 * hands it over as `srcObject`. `src` stays as the app has written it. Where the web view plays them by itself, nothing here happens.
 */
const PART = 1024 * 1024;
const LANES = 4;
/** On a busy computer, WebKitGTK 2.52 refuses at times what it plays the next time, also without anything of this. */
const CHANCES = 4;

/** What is played in place of what the web view could not. */
type Stand = {
  /** Those that are still to be tried: more than one with several `<source>`. */
  left: readonly string[];
  address: string;
  /** Who is told when none of them can be read. */
  readonly target: Element;
  /** The web view has the file. */
  isGiven: boolean;
  /** What it was given last, and how often it may still be given that. */
  file: Blob | undefined;
  chances: number;
  hasFailed: boolean;
  wantsToPlay: boolean;
  /** Until the file is read. */
  done: Promise<void>;
  readonly stop: AbortController;
};
const stands = new WeakMap<HTMLMediaElement, Stand>();

/** Of before the page runs: what answers requests in place of a server has nothing to do with it. */
const { fetch: get } = globalThis;
const { prototype } = HTMLMediaElement;
// oxlint-disable-next-line typescript/unbound-method -- they are called with the `this` of the page
const { play, pause, load, setAttribute } = prototype;
const accessor = (name: 'src' | 'srcObject' | 'currentSrc'): PropertyDescriptor =>
  Object.getOwnPropertyDescriptor(prototype, name) ?? {};
const [src, srcObject, currentSrc] = [
  accessor('src'),
  accessor('srcObject'),
  accessor('currentSrc'),
];

const isOwn = (address: string): boolean => address.startsWith(`${location.origin}/`);

/** In parts, for a web view takes much longer for one answer that is large. */
async function read(address: string, signal: AbortSignal): Promise<Blob> {
  const part = async (at: number): Promise<Response> => {
    const range = `bytes=${String(at)}-${String(at + PART - 1)}`;
    const answer = await get.call(globalThis, address, { headers: { range }, signal });
    if (!answer.ok) throw new Error(`${address}: ${String(answer.status)}`);
    return answer;
  };
  const first = await part(0);
  const parts = [await first.blob()];
  const type = first.headers.get('content-type') ?? '';
  // A server for development may give all of it at once
  const size = first.status === 206 ? Number(first.headers.get('content-range')?.split('/')[1]) : 0;
  let next = 1;
  const go = async (): Promise<void> => {
    const at = next;
    if (!(at * PART < size)) return;
    next += 1;
    const answer = await part(at * PART);
    parts[at] = await answer.blob();
    await go();
  };
  await Promise.all(Array.from({ length: LANES }, go));
  return new Blob(parts, { type });
}

/** `#t=10` in the address: where to begin. */
const beginOf = (address: string): number =>
  Number(/#(?:.*&)?t=(?:npt:)?(?<begin>[\d.]+)/u.exec(address)?.groups?.['begin'] ?? 0);

let answered: Promise<boolean> | undefined;
/**
 * Whether the policy that the app has written for itself lets a file be handed over. The web view says nothing of it to the element, which
 * would wait for ever. So an empty file goes first: that is an error, or against the policy.
 */
function mayGive(): Promise<boolean> {
  answered ??= new Promise((resolve) => {
    const first = document.createElement('audio');
    document.addEventListener('securitypolicyviolation', ({ effectiveDirective, blockedURI }) => {
      if (effectiveDirective !== 'media-src' || !blockedURI.startsWith('blob')) return;
      console.error(
        "okeru: on Linux, the videos and sounds of the app need `media-src 'self' blob:` in its Content-Security-Policy",
      );
      resolve(false);
    });
    first.addEventListener('error', () => {
      resolve(true);
    });
    srcObject.set?.call(first, new Blob([]));
  });
  return answered;
}

async function giveNext(media: HTMLMediaElement, stand: Stand): Promise<void> {
  const [address, ...left] = stand.left;
  if (address === undefined) {
    stand.hasFailed = true;
    stand.target.dispatchEvent(new Event('error'));
    return;
  }
  Object.assign(stand, { address, left });
  const [file, may] = await Promise.all([
    read(address, stand.stop.signal).catch(() => undefined),
    mayGive(),
  ]);
  // The page plays something else by now
  if (stands.get(media) !== stand) return;
  if (file === undefined || !may) {
    await giveNext(media, stand);
    return;
  }
  Object.assign(stand, { file, chances: CHANCES });
  give(media, stand, file);
}
function give(media: HTMLMediaElement, stand: Stand, file: Blob): void {
  stand.isGiven = true;
  // It begins anew with the file
  const { currentTime, playbackRate } = media;
  srcObject.set?.call(media, file);
  media.playbackRate = playbackRate;
  const at = currentTime || beginOf(stand.address);
  if (at > 0) media.currentTime = at;
  // What becomes of it, `play()` of the page hears
  if (stand.wantsToPlay) void Promise.allSettled([play.call(media)]);
}
function begin(media: HTMLMediaElement, target: Element, left: readonly string[]): Stand {
  const stand: Stand = {
    left,
    address: '',
    target,
    isGiven: false,
    file: undefined,
    chances: CHANCES,
    hasFailed: false,
    wantsToPlay: !media.paused,
    done: Promise.resolve(),
    stop: new AbortController(),
  };
  stands.set(media, stand);
  stand.done = giveNext(media, stand);
  return stand;
}
/** The page wants something else, or the same from the beginning. */
function forget(media: HTMLMediaElement): void {
  const stand = stands.get(media);
  if (stand === undefined) return;
  stands.delete(media);
  stand.stop.abort();
  if (stand.isGiven) srcObject.set?.call(media, null);
}

const isRefused = (error: unknown): boolean =>
  error instanceof DOMException && error.name === 'NotSupportedError';
/** The web view has refused the file that it was given. Whether it gets that once more, or the next. */
function giveAgain(media: HTMLMediaElement, stand: Stand): boolean {
  if (stands.get(media) !== stand || stand.hasFailed) return false;
  // The event and `play()` both tell of it, and the first has seen to it
  if (!stand.isGiven || media.error === null) return true;
  stand.wantsToPlay ||= !media.paused;
  if (stand.file !== undefined && stand.chances > 0) {
    stand.chances -= 1;
    give(media, stand, stand.file);
    return true;
  }
  if (stand.left.length === 0) return false;
  stand.isGiven = false;
  stand.done = giveNext(media, stand);
  return true;
}
/** Once the file is there. `refused` is what the page hears when there is none. */
async function playGiven(media: HTMLMediaElement, stand: Stand, refused: unknown): Promise<void> {
  await stand.done;
  if (stands.get(media) !== stand || stand.hasFailed || !stand.wantsToPlay) throw refused;
  try {
    await play.call(media);
  } catch (error) {
    if (!isRefused(error) || !giveAgain(media, stand)) throw error;
    await playGiven(media, stand, error);
  }
}

/** Whether the page is not to hear of it, for the file is on its way. */
function isMended(media: HTMLMediaElement, target: Element): boolean {
  const stand = stands.get(media);
  const isUnknown =
    target !== media || media.error?.code === MediaError.MEDIA_ERR_SRC_NOT_SUPPORTED;
  if (stand === undefined) {
    const all = [...media.querySelectorAll<HTMLSourceElement>(':scope > source')];
    const from = all.findIndex((source) => source.isSameNode(target));
    const [first = '', ...others] =
      target === media ? [media.src] : all.slice(from).map((source) => source.src);
    if (!isUnknown || !isOwn(first)) return false;
    begin(media, target, [first, ...others.filter(isOwn)]);
    return true;
  }
  if (stand.hasFailed) return false;
  if (!stand.isGiven) return true;
  return target === media && isUnknown && giveAgain(media, stand);
}
function onError(event: Event): void {
  const { target } = event;
  if (!event.isTrusted || !(target instanceof Element)) return;
  const media = target instanceof HTMLSourceElement ? target.parentElement : target;
  if (media instanceof HTMLMediaElement && isMended(media, target))
    event.stopImmediatePropagation();
}
/** Before the page does. An element that is not in the page tells nobody else. */
const hear = (place: EventTarget): void => place.addEventListener('error', onError, true);

const changed = {
  async play(this: HTMLMediaElement): Promise<void> {
    hear(this);
    const before = stands.get(this);
    if (before !== undefined) before.wantsToPlay = true;
    try {
      await play.call(this);
    } catch (error) {
      // It may come before the event
      const isNew = isRefused(error) && !stands.has(this) && isOwn(this.src);
      const stand = isNew ? begin(this, this, [this.src]) : stands.get(this);
      if (stand === undefined) throw error;
      if (isNew) stand.wantsToPlay = true;
      await playGiven(this, stand, error);
    }
  },
  pause(this: HTMLMediaElement): void {
    const stand = stands.get(this);
    if (stand !== undefined) stand.wantsToPlay = false;
    pause.call(this);
  },
  load(this: HTMLMediaElement): void {
    hear(this);
    forget(this);
    load.call(this);
  },
  setAttribute(this: HTMLMediaElement, name: string, value: string): void {
    if (name.toLowerCase() === 'src') {
      hear(this);
      forget(this);
    }
    setAttribute.call(this, name, value);
  },
};

export function playOwnFiles(): void {
  hear(globalThis);
  Object.entries(changed).forEach(([name, value]) => {
    Object.defineProperty(prototype, name, { value, configurable: true, writable: true });
  });
  Object.defineProperties(prototype, {
    src: {
      ...src,
      set(this: HTMLMediaElement, value: unknown) {
        hear(this);
        forget(this);
        src.set?.call(this, value);
      },
    },
    srcObject: {
      ...srcObject,
      get(this: HTMLMediaElement): unknown {
        return stands.get(this)?.isGiven === true ? null : srcObject.get?.call(this);
      },
      set(this: HTMLMediaElement, value: unknown) {
        forget(this);
        srcObject.set?.call(this, value);
      },
    },
    currentSrc: {
      ...currentSrc,
      get(this: HTMLMediaElement): unknown {
        const stand = stands.get(this);
        return stand?.isGiven === true ? stand.address : currentSrc.get?.call(this);
      },
    },
  });
  globalThis.Audio = new Proxy(Audio, {
    construct(target, given: [string?], asked: typeof Audio) {
      const audio = Reflect.construct(target, given, asked);
      hear(audio);
      return audio;
    },
  });
  // What happens in there is not told outside
  // oxlint-disable-next-line typescript/unbound-method -- it is called with the `this` of the page
  const { attachShadow } = Element.prototype;
  Element.prototype.attachShadow = function attach(this: Element, how: ShadowRootInit): ShadowRoot {
    const root = attachShadow.call(this, how);
    hear(root);
    return root;
  };
}
