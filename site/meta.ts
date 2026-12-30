/** サイトの置き場所。設定（docs.config.ts）と scripts/site.ts が読む */
export const REPO = 'https://github.com/aozame-io/okeru';
export const PUBLIC = 'https://aozame-io.github.io/okeru/';
/** いま作っているサイトの場所。PR のプレビュー（scripts/prPreview.ts）では、PUBLIC の中の pr/<番号>/guide/ になる */
export const SITE = process.env['SITE'] ?? PUBLIC;
/** サンプルアプリ（`mise run examples` の出力）を置くフォルダ */
export const DEMO_DIR = 'demo';
/** サンプルの部品のカタログ（`mise run catalog:build` の出力）を置くフォルダ */
export const CATALOG_DIR = 'catalog';
/** PR のプレビューを置くフォルダ。scripts/pages.ts が入れる */
export const PREVIEWS_DIR = 'pr';
/** 開発レポートを置くフォルダ。.github/workflows/pages.yml が、サイトのビルドのあとに入れる */
export const REPORT_DIR = 'dev-report';
/** 日本語の書体の CSS の場所（site/japaneseFont.ts が作る） */
export const FONT_CSS = 'fonts/ja.css';
