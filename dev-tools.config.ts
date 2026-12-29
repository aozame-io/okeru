import type { DevToolsConfig } from '@aozame/dev-tools';

// aozame-io で共通の決まりのうち、このリポジトリで足すもの
export default {
  // 書かないと、ライセンスは何も言われずに検査されない
  conventions: { license: 'MIT' },
} satisfies DevToolsConfig;
