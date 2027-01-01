/** @aozame/dev-tools の設定。決まりの一覧は、その README */
import type { DevToolsConfig } from '@aozame/dev-tools';

export default {
  conventions: {
    // 書かないと、ライセンスは何も言われずに検査されない
    license: 'MIT',
    ruleTests: [{ files: ['scripts/lint/*.ts'], tests: ['tests/*.test.ts'] }],
  },
  // 数や、試験での例外は clippy.toml。整形だけ nightly（import の並べ方などが、まだ安定版に無い）。組み立てと検査は rust-toolchain.toml の版
  rust: { strict: true, fmtToolchain: 'nightly-2026-11-20' },
} satisfies DevToolsConfig;
