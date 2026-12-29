/**
 * The title bar that the page paints itself, by the names of the web: `navigator.windowControlsOverlay`, and `app-region` and
 * `titlebar-area-*` in CSS. No web view of a system has them all, so here are the same as variables: `--app-region: drag` and
 * `var(--titlebar-area-x)`. The buttons of a Mac are those of the system. Windows and Linux have none without a title bar, so they are here.
 */
import { ask, system } from './ask';
import { boundsIn, numberIn } from './given';

/** Whether the app has asked for it in its manifest. */
declare const OVERLAY: boolean;

/** As wide as those of Windows. */
const WIDTH = 46;
const PATHS = {
  minimize: 'M0 5.5h10',
  maximize: 'M.5.5h9v9h-9z',
  restore: 'M.5 2.5h7v7h-7zM2.5 2.5v-2h7v7h-2',
  close: 'M.5.5l9 9M9.5.5l-9 9',
};
const STYLE = `
  :host { all: initial; position: fixed; inset: 0 0 auto auto; z-index: 2147483647; display: flex; height: var(--titlebar-area-height);
    color: inherit; --app-region: no-drag; -webkit-app-region: no-drag; app-region: no-drag }
  :host([hidden]) { display: none }
  button { all: unset; width: ${String(WIDTH)}px; display: grid; place-items: center; cursor: default }
  button:hover, button.over { background: rgb(128 128 128 / 25%) }
  button:active { background: rgb(128 128 128 / 40%) }
  button:last-child:hover { background: #c42b1c; color: #fff }
  :host(.behind) button:not(:hover) { opacity: 0.5 }
  svg { width: 10px; height: 10px; fill: none; stroke: currentcolor }`;

// oxlint-disable-next-line node/no-sync -- CSS を入れるだけで、待つものは無い
const fill = (style: CSSStyleSheet, text: string): void => style.replaceSync(text);
const styleOf = (text: string): CSSStyleSheet => {
  const style = new CSSStyleSheet();
  fill(style, text);
  return style;
};
function button(name: 'close' | 'maximize' | 'minimize', onClick: () => void): HTMLButtonElement {
  const made = document.createElement('button');
  made.tabIndex = -1;
  made.ariaLabel = name;
  const picture = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  path.setAttribute('d', PATHS[name]);
  picture.append(path);
  made.append(picture);
  made.addEventListener('click', onClick);
  return made;
}

type Area = { x: number; width: number; height: number };
class Overlay extends EventTarget {
  area: Area = { x: 0, width: 0, height: 0 };
  ongeometrychange: ((event: Event) => void) | null = null;
  get visible(): boolean {
    return this.area.height > 0;
  }
  getTitlebarAreaRect(): DOMRect {
    const { x, width, height } = this.area;
    return new DOMRect(x, 0, width, height);
  }
  tell(area: Area): void {
    if (JSON.stringify(area) === JSON.stringify(this.area)) return;
    this.area = area;
    const event = Object.assign(new Event('geometrychange'), {
      visible: this.visible,
      titlebarAreaRect: this.getTitlebarAreaRect(),
    });
    this.dispatchEvent(event);
    this.ongeometrychange?.(event);
  }
}

const EDGES = {
  north: 'ns-resize',
  northeast: 'nesw-resize',
  east: 'ew-resize',
  southeast: 'nwse-resize',
  south: 'ns-resize',
  southwest: 'nesw-resize',
  west: 'ew-resize',
  northwest: 'nwse-resize',
} as const;
/** By which edge of the page the mouse would make the window larger. */
function edgeAt({ clientX: x, clientY: y }: MouseEvent): keyof typeof EDGES | undefined {
  const [thin, corner] = [5, 12];
  const [right, below] = [innerWidth - x, innerHeight - y];
  if (Math.min(x, y, right, below) >= thin) return undefined;
  const along = y < corner ? 'north' : below <= corner ? 'south' : '';
  const across = x < corner ? 'west' : right <= corner ? 'east' : '';
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- 端にいるので、少なくとも片方はある。組み合わせは上の名前の全部
  return `${along}${across}` as keyof typeof EDGES;
}

/** `app-region` itself is not known to every web view, and what it does not know it leaves out. */
const isBar = ({ target, button: pressed }: MouseEvent): boolean =>
  pressed === 0 &&
  target instanceof Element &&
  getComputedStyle(target).getPropertyValue('--app-region').trim() === 'drag';

/** Holds the window by the parts of the page that are said to be the bar. */
function holds(isWhole: () => boolean): void {
  let from: MouseEvent | undefined;
  addEventListener('mousedown', (event: MouseEvent) => {
    if (event.defaultPrevented || !isBar(event)) return;
    // No text is chosen on the way
    event.preventDefault();
    if (event.detail === 2) void ask('zoom');
    else if (system === 'macos') void ask('hold', '"bar"');
    else from = event;
  });
  // On the other systems the page hears nothing more of the mouse once the window goes with it, not even the second click
  addEventListener('mousemove', (event: MouseEvent) => {
    if (from === undefined) return;
    if ((event.buttons & 1) === 0) from = undefined;
    else if (Math.hypot(event.clientX - from.clientX, event.clientY - from.clientY) > 3) {
      from = undefined;
      void ask('hold', '"bar"');
    }
  });
  if (system !== 'linux') return;
  // A window without a frame has no edges there
  const pointer = styleOf('');
  document.adoptedStyleSheets.push(pointer);
  let shown: string | undefined;
  const edgeOf = (event: MouseEvent): keyof typeof EDGES | undefined =>
    isWhole() ? undefined : edgeAt(event);
  addEventListener(
    'mousemove',
    (event: MouseEvent) => {
      const edge = event.buttons === 0 ? edgeOf(event) : undefined;
      if (edge === shown) return;
      shown = edge;
      fill(pointer, edge === undefined ? '' : `* { cursor: ${EDGES[edge]} !important }`);
    },
    { capture: true },
  );
  addEventListener(
    'mousedown',
    (event: MouseEvent) => {
      const edge = event.button === 0 ? edgeOf(event) : undefined;
      if (edge === undefined) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      void ask('hold', JSON.stringify(edge));
    },
    { capture: true },
  );
}

/** What the page gets when it paints the bar. `setHeight` is for `setTitleBarHeight()`. */
function begin(): { overlay: Overlay; setHeight: (height: number) => Promise<void> } {
  const overlay = new Overlay();
  const variables = styleOf('');
  document.adoptedStyleSheets.push(variables);
  const isMac = system === 'macos';
  // Until the system has said it: as it is with the height that a bar begins with
  let bar = { height: 32, left: isMac ? 79 : 0, isWhole: false, isFull: false };

  const host = document.createElement('okeru-window-buttons');
  const zoom = button('maximize', () => void ask('zoom'));
  if (!isMac) {
    const root = host.attachShadow({ mode: 'closed' });
    root.adoptedStyleSheets = [styleOf(STYLE)];
    root.append(
      button('minimize', () => void ask('state', '"minimized"')),
      zoom,
      button('close', () => void ask('close')),
    );
    const add = (): void => {
      // oxlint-disable-next-line typescript/no-unnecessary-condition -- 読み込みの初めには、まだ body が無い
      if (!host.isConnected && document.body !== null) document.body.append(host);
    };
    // An app may put all of its page anew
    new MutationObserver(add).observe(document, { childList: true, subtree: true });
    addEventListener('focus', () => host.classList.remove('behind'));
    addEventListener('blur', () => host.classList.add('behind'));
    // Windows has the mouse there itself, and says so
    Object.defineProperty(globalThis, 'okeruOver', {
      value: (isOver: boolean) => zoom.classList.toggle('over', isOver),
    });
  }

  const show = (): void => {
    const { height, left, isWhole, isFull } = bar;
    const has = height > 0 && !isFull;
    const x = has ? left : 0;
    const right = has && !isMac ? 3 * WIDTH : 0;
    host.hidden = !has;
    zoom.querySelector('path')?.setAttribute('d', PATHS[isWhole ? 'restore' : 'maximize']);
    fill(
      variables,
      `:root { --titlebar-area-x: ${String(x)}px; --titlebar-area-y: 0px;
      --titlebar-area-width: calc(100vw - ${String(x + right)}px); --titlebar-area-height: ${String(height)}px }`,
    );
    // On the web there is none in a window that fills the screen
    const area = { x, width: innerWidth - x - right, height };
    overlay.tell(has ? area : { x: 0, width: 0, height: 0 });
  };
  const lay = async (): Promise<void> => {
    const { state } = await boundsIn(await ask('state', 'null'));
    const isFull = state === 'fullscreen' || document.fullscreenElement !== null;
    const { height } = bar;
    const scale = devicePixelRatio;
    const place = [innerWidth - 2 * WIDTH, 0, WIDTH, height].map((side) =>
      Math.round(side * scale),
    );
    const isThere = system === 'windows' && height > 0 && !isFull;
    const sent = { height, button: isThere ? place : null };
    const left = await numberIn(await ask('titlebar', JSON.stringify(sent)));
    bar = { ...bar, left, isWhole: state === 'maximized', isFull };
    show();
  };
  show();
  void lay();
  addEventListener('resize', () => void lay());
  holds(() => bar.isWhole || bar.isFull);
  return {
    overlay,
    async setHeight(height) {
      bar = { ...bar, height };
      await lay();
    },
  };
}

const own = OVERLAY ? begin() : undefined;
export const overlay = own?.overlay;
export async function setTitleBarHeight(height: number): Promise<void> {
  if (!(height >= 0 && height <= 400)) throw new TypeError('a title bar is 0 to 400 pixels high');
  await own?.setHeight(height);
}
