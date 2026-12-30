/** @aozame/dev-tools の設定。決まりの一覧は、その README */
import type { DevToolsConfig } from '@aozame/dev-tools';

import { LINTS } from './scripts/lint/rust';

export default {
  conventions: {
    // 書かないと、ライセンスは何も言われずに検査されない
    license: 'MIT',
    ruleTests: [{ files: ['scripts/lint/*.ts'], tests: ['tests/*.test.ts'] }],
  },
  rust: { lints: LINTS },
} satisfies DevToolsConfig;
