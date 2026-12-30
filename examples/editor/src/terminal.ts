/** 下の欄のターミナル。シェルの起動と入出力は okeru、画面は xterm.js。隠しても、シェルは動いたまま */
import { openTerminal } from '@okeru/webview/page';
import { FitAddon } from '@xterm/addon-fit';
import { Terminal } from '@xterm/xterm';

import '@xterm/xterm/css/xterm.css';

const isMac = navigator.platform.startsWith('Mac');
const dark = matchMedia('(prefers-color-scheme: dark)');

export class Shell {
  readonly place = document.createElement('div');
  readonly #screen: Terminal;
  readonly #fit = new FitAddon();
  readonly #sized = new ResizeObserver(() => this.#fill());
  #isOpen = false;
  constructor() {
    this.place.className = 'terminal';
    const { fontFamily } = getComputedStyle(document.documentElement);
    const mono = getComputedStyle(document.body).getPropertyValue('--najimu-font-mono');
    this.#screen = new Terminal({
      fontFamily: mono === '' ? fontFamily : mono,
      fontSize: 13,
      // 明るい背景で、黄色などが読めなくならないように
      minimumContrastRatio: 4.5,
    });
    this.#screen.loadAddon(this.#fit);
    // Ctrl+C はプログラムを止めるキーなので、コピーは Ctrl+Shift+C。Mac では ⌘C がそのまま使える
    this.#screen.attachCustomKeyEventHandler((event) => {
      if (isMac || !event.ctrlKey || !event.shiftKey || event.code !== 'KeyC') return true;
      event.preventDefault();
      if (event.type === 'keydown') void navigator.clipboard.writeText(this.#screen.getSelection());
      return false;
    });
  }
  #fill(): void {
    if (this.place.clientHeight > 0) this.#fit.fit();
  }
  readonly #paint = (): void => {
    const { color, backgroundColor } = getComputedStyle(this.place);
    this.#screen.options.theme = {
      foreground: color,
      background: backgroundColor,
      cursor: color,
      cursorAccent: backgroundColor,
      selectionBackground: '#7f9fdf66',
    };
  };
  /** 欄に出す。片付ける関数を返す */
  show(parent: Element): () => void {
    parent.append(this.place);
    if (!this.#isOpen) this.#screen.open(this.place);
    this.#isOpen = true;
    this.#paint();
    dark.addEventListener('change', this.#paint);
    this.#fill();
    this.#sized.observe(this.place);
    this.#screen.focus();
    return () => {
      dark.removeEventListener('change', this.#paint);
      this.#sized.disconnect();
      this.place.remove();
    };
  }
  /** シェルが終わるまで待つ */
  async run(cwd: string | undefined): Promise<void> {
    const screen = this.#screen;
    const shell = await openTerminal({
      columns: screen.cols,
      rows: screen.rows,
      ...(cwd === undefined ? {} : { cwd }),
    });
    const keys = shell.input.getWriter();
    // 終わったシェルには、もう書けない
    const write = async (what: string): Promise<void> => {
      try {
        await keys.write(what);
      } catch {}
    };
    screen.onData((text) => void write(text));
    screen.onResize(({ cols, rows }) => void shell.resize(cols, rows).catch(() => {}));
    void shell.resize(screen.cols, screen.rows).catch(() => {});
    // 画面が描き終わるまで、次を受け取らない
    await shell.output.pipeTo(
      new WritableStream({ write: (part) => new Promise((done) => screen.write(part, done)) }),
    );
  }
  end(): void {
    this.#sized.disconnect();
    this.#screen.dispose();
  }
}
