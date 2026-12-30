/** 開いているファイルの中身。2 つに分けた画面で同じファイルを開いても、中身は 1 つ */
import { autocompletion, closeBrackets, closeBracketsKeymap } from '@codemirror/autocomplete';
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands';
import {
  bracketMatching,
  foldGutter,
  foldKeymap,
  indentOnInput,
  type LanguageSupport,
  syntaxHighlighting,
} from '@codemirror/language';
import { highlightSelectionMatches, search, searchKeymap } from '@codemirror/search';
import {
  Annotation,
  Compartment,
  EditorState,
  type Extension,
  type Text,
  Transaction,
  type TransactionSpec,
} from '@codemirror/state';
import {
  drawSelection,
  EditorView,
  highlightActiveLine,
  highlightActiveLineGutter,
  keymap,
  lineNumbers,
  rectangularSelection,
} from '@codemirror/view';
import { classHighlighter } from '@lezer/highlight';

import type { Draft } from './kept';

/** 使うときに読み込む */
const LANGUAGES: Record<string, () => Promise<LanguageSupport>> = {
  ts: async () => (await import('@codemirror/lang-javascript')).javascript({ typescript: true }),
  tsx: async () =>
    (await import('@codemirror/lang-javascript')).javascript({ typescript: true, jsx: true }),
  js: async () => (await import('@codemirror/lang-javascript')).javascript({ jsx: true }),
  html: async () => (await import('@codemirror/lang-html')).html(),
  css: async () => (await import('@codemirror/lang-css')).css(),
  json: async () => (await import('@codemirror/lang-json')).json(),
  md: async () => (await import('@codemirror/lang-markdown')).markdown(),
  rs: async () => (await import('@codemirror/lang-rust')).rust(),
};
const SAME: Record<string, string> = {
  mts: 'ts',
  cts: 'ts',
  jsx: 'js',
  mjs: 'js',
  cjs: 'js',
  htm: 'html',
  webmanifest: 'json',
};

const EDITING: Extension = [
  lineNumbers(),
  highlightActiveLineGutter(),
  foldGutter(),
  history(),
  drawSelection(),
  EditorState.allowMultipleSelections.of(true),
  indentOnInput(),
  bracketMatching(),
  closeBrackets(),
  autocompletion(),
  rectangularSelection(),
  highlightActiveLine(),
  highlightSelectionMatches(),
  search({ top: true }),
  syntaxHighlighting(classHighlighter),
  keymap.of([
    ...closeBracketsKeymap,
    ...defaultKeymap,
    ...searchKeymap,
    ...historyKeymap,
    ...foldKeymap,
    indentWithTab,
  ]),
];

/** 隣の画面で書いた分。そこから、また隣へは送らない */
const fromBeside = Annotation.define<boolean>();

/** 改行は、あったとおりに書き戻す */
const endingsOf = (text: string): Extension =>
  EditorState.lineSeparator.of(text.includes('\r\n') ? '\r\n' : '\n');
async function textOf(file: File): Promise<string> {
  // 文字でない物を書き戻すと壊れるので、開かない
  const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
  const text = decoder.decode(await file.arrayBuffer());
  if (text.includes('\0')) throw new TypeError('文字のファイルではありません');
  return text;
}
/** 変わった所だけにする。全部を入れ替えると、カーソルが頭に飛ぶ */
function between(old: Text, fresh: Text): { from: number; to: number; insert: Text } {
  const [one, other] = [old.toString(), fresh.toString()];
  const most = Math.min(one.length, other.length);
  let from = 0;
  // oxlint-disable-next-line no-restricted-syntax -- 大きなファイルでも、配列を作らずに数える
  while (from < most && one[from] === other[from]) from += 1;
  let end = 0;
  // oxlint-disable-next-line no-restricted-syntax -- 大きなファイルでも、配列を作らずに数える
  while (end < most - from && one.at(-1 - end) === other.at(-1 - end)) end += 1;
  return { from, to: one.length - end, insert: fresh.slice(from, other.length - end) };
}

export class Document {
  readonly path: string;
  readonly handle: FileSystemFileHandle;
  #state: EditorState;
  #saved: Text;
  /** 読んだか書いたときの、ファイルの時刻 */
  #writtenAt: number;
  readonly #views = new Set<EditorView>();
  readonly #language = new Compartment();
  readonly #endings = new Compartment();
  /** 未保存かどうかが変わった、または中身が変わった */
  onChange: () => void = () => {};

  private constructor(path: string, handle: FileSystemFileHandle, file: File, text: string) {
    this.path = path;
    this.handle = handle;
    this.#writtenAt = file.lastModified;
    this.#state = EditorState.create({
      doc: text,
      extensions: [EDITING, this.#language.of([]), this.#endings.of(endingsOf(text))],
    });
    this.#saved = this.#state.doc;
    void this.#speak();
  }
  /** 文字のファイルでなければ失敗する。`draft` は、前に閉じたときの書きかけ */
  static async open(path: string, handle: FileSystemFileHandle, draft?: Draft): Promise<Document> {
    const file = await handle.getFile();
    const opened = new Document(path, handle, file, await textOf(file));
    if (draft !== undefined) opened.take(draft);
    return opened;
  }
  /** 書きかけを、今の中身の代わりに入れる */
  take({ text, writtenAt }: Draft): void {
    this.#replace(text);
    this.#writtenAt = writtenAt;
  }
  #replace(text: string): Text {
    this.#change({ effects: this.#endings.reconfigure(endingsOf(text)) });
    const fresh = this.#now.toText(text);
    this.#change({ changes: between(this.#now.doc, fresh) });
    return fresh;
  }
  async #speak(): Promise<void> {
    const ending = this.path.split('.').pop()?.toLowerCase() ?? '';
    const language = await LANGUAGES[SAME[ending] ?? ending]?.();
    if (language !== undefined) this.#change({ effects: this.#language.reconfigure(language) });
  }
  /** 画面があればそこへ、無ければ覚えている中身へ */
  #change(spec: TransactionSpec): void {
    if (this.#views.size === 0) this.#state = this.#state.update(spec).state;
    this.#views.forEach((view) => view.dispatch({ ...spec, annotations: fromBeside.of(true) }));
  }
  get name(): string {
    return this.path.split('/').pop() ?? this.path;
  }
  get #now(): EditorState {
    const [view] = this.#views;
    return view?.state ?? this.#state;
  }
  get text(): string {
    return this.#now.sliceDoc();
  }
  /** 選んでいる所。何も選んでいなければ、カーソルの所 */
  get selected(): { line: number; column: number; length: number } {
    const { from, to } = this.#now.selection.main;
    const line = this.#now.doc.lineAt(from);
    return { line: line.number, column: from - line.from, length: to - from };
  }
  get isSaved(): boolean {
    return this.#now.doc.eq(this.#saved);
  }
  show(parent: Element): EditorView {
    const view = new EditorView({
      state: this.#now,
      parent,
      dispatchTransactions: (transactions, own) => {
        own.update(transactions);
        transactions
          .filter((one) => !one.changes.empty && one.annotation(fromBeside) !== true)
          .forEach((one) => {
            const others = [...this.#views].filter((other) => other !== own);
            others.forEach((other) =>
              other.dispatch({
                changes: one.changes,
                annotations: [fromBeside.of(true), Transaction.addToHistory.of(false)],
              }),
            );
          });
        if (transactions.some((one) => one.docChanged)) this.onChange();
      },
    });
    this.#views.add(view);
    return view;
  }
  hide(view: EditorView): void {
    this.#state = view.state;
    this.#views.delete(view);
    view.destroy();
  }
  get draft(): Draft {
    return { text: this.text, writtenAt: this.#writtenAt };
  }
  /** ほかのアプリが書き換えた中身に合わせる。書きかけがあれば触らず、保存するときに聞く */
  async follow(): Promise<void> {
    const file = await this.handle.getFile();
    if (file.lastModified === this.#writtenAt) return;
    const text = await textOf(file);
    if (!this.isSaved) return;
    this.#writtenAt = file.lastModified;
    this.#saved = this.#replace(text);
    this.onChange();
  }
  /** 読んだあとに、ほかのアプリが書き換えたか */
  async hasChangedOutside(): Promise<boolean> {
    const { lastModified } = await this.handle.getFile();
    return lastModified !== this.#writtenAt;
  }
  async save(): Promise<void> {
    const { doc } = this.#now;
    const writing = await this.handle.createWritable();
    await writing.write(this.text);
    await writing.close();
    this.#writtenAt = (await this.handle.getFile()).lastModified;
    // 書いている間に打った分は、まだ保存していない
    this.#saved = doc;
    this.onChange();
  }
}
