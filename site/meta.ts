/** サイトの置き場所。VitePress の設定・テーマ・scripts/site.ts が読む */
export const REPO = 'https://github.com/aozame-io/okeru';
export const SITE = 'https://aozame-io.github.io/okeru/';
/** サイトを置くパス（`/okeru/`）。VitePress の base */
export const BASE = new URL(SITE).pathname;
/** サンプルアプリ（`mise run examples` の出力）を置くフォルダ */
export const DEMO_DIR = 'demo';
/** 日本語の書体の CSS の場所（site/japaneseFont.ts が作る） */
export const FONT_CSS = 'fonts/ja.css';
