/** Markdown の検査（`mise run lint:md`）。空行や記号の選び方は `bun fmt` が揃えるので外す */
export default {
  globs: ['**/*.md'],
  gitignore: true,
  config: { default: true, extends: 'markdownlint/style/prettier', 'no-inline-html': false },
};
