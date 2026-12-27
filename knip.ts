import shared from '@aozame/dev-tools/knip';
import type { KnipConfig } from 'knip';

export default {
  ...shared,
  // worker.ts は scripts/pack.ts が文字列にして finish.ts に埋めるので、import では辿れない
  workspaces: {
    '.': {
      entry: [
        'src/{page,finish,vite,nuxt,sveltekit,cli,worker}.ts',
        // scripts/pack.ts が more.ts と差し替える
        'src/worker/less.ts',
        'scripts/*.ts',
        // 開発レポートの設定。pages.yml が、別に取ってくる Sodatsu に読ませる
        'sodatsu.config.ts',
        'e2e/*.{spec,test}.ts',
      ],
      project: ['src/**', 'scripts/**', 'e2e/*.ts', 'tests/**'],
    },
    site: { project: ['*.ts', '.vitepress/*.ts'] },
  },
} satisfies KnipConfig;
