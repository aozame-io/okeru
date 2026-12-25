/** Markdown の検査（`mise run lint:md`）。決まりは @aozame/dev-tools */
import config from '@aozame/dev-tools/markdownlint';

export default { globs: ['**/*.md'], gitignore: true, config };
