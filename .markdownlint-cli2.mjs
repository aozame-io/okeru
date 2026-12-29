/** Markdown の検査（`mise run lint:md`）。決まりは @aozame/dev-tools */
import shared from '@aozame/dev-tools/markdownlint';

export default {
  globs: ['**/*.md'],
  gitignore: true,
  // markdownlint の同じ目的の2つは、日本語の文を読み違える
  customRules: ['@aozame/dev-tools/markdown-text'],
  config: { ...shared, 'no-bare-urls': false, 'descriptive-link-text': false },
};
