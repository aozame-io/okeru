import shared from '@aozame/dev-tools/knip';
import type { KnipConfig } from 'knip';

export default {
  ...shared,
  workspaces: {
    '.': {
      // sodatsu.config.ts は開発レポートの設定。pages.yml が、別に取ってくる Sodatsu に読ませる
      entry: ['scripts/*.ts', 'scripts/lint/*.ts', 'sodatsu.config.ts'],
      project: ['scripts/**', 'tests/**'],
    },
    'packages/core': { project: ['src/**', 'build/*.ts', 'tests/**'] },
    'packages/config': { project: ['src/**', '*.ts', 'tests/**'] },
    'packages/pwa': {
      entry: [
        // ワーカーは pack.ts が文字列にして finish.ts に埋めるので、import では辿れない
        'src/{page,finish,config,vite,nuxt,sveltekit,hono,push,cli}.ts',
        'src/worker/{worker,dev,beside}.ts',
        'src/page/relayed.ts',
        // pack.ts が more.ts と差し替える
        'src/worker/less.ts',
        'e2e/*.{setup,spec,test}.ts',
      ],
      project: ['src/**', '*.ts', 'e2e/*.ts', 'e2e/film/*.ts', 'tests/**'],
    },
    'packages/webview': {
      entry: [
        // page.ts と driver.ts は pack.ts がそれだけの JavaScript にする
        'src/{index,inPage,cli,config,vite,page,test}.ts',
        // 画面が使う `@okeru/helper` が読む
        'src/inPage/helper.ts',
        'src/test/driver.ts',
        '{host,pack}.ts',
        'e2e/*.ts',
        'e2e/sample/{,makers/,dev/,updates/}main.ts',
        'e2e/sample/helper/helper.ts',
        'e2e/sample/fetch.ts',
      ],
      project: ['src/**', '*.ts', 'e2e/**/*.ts', 'tests/**'],
    },
    'packages/mobile': {
      entry: [
        // page.ts は pack.ts がそれだけの JavaScript にする
        'src/{index,cli,config,page,inPage}.ts',
        // device.ts が組み立てる
        'tests/sample/main.ts',
      ],
      project: ['src/**', '*.ts', 'tests/**'],
    },
    // Film.tsx は、設定（docs.config.ts）が場所で指す
    site: { entry: ['Film.tsx'], project: ['*.{ts,tsx}'] },
  },
} satisfies KnipConfig;
