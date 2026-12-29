/** @aozame/dev-tools の設定。決まりの一覧は、その README */
import type { DevToolsConfig } from '@aozame/dev-tools';

export default {
  conventions: {
    ruleTests: [{ files: ['scripts/lint/*.ts'], tests: ['tests/*.test.ts'] }],
  },
} satisfies DevToolsConfig;
