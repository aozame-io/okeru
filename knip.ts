import type { KnipConfig } from 'knip';

export default {
  // worker.ts は scripts/pack.ts が文字列にして finish.ts に埋めるので、import では辿れない
  workspaces: {
    '.': {
      entry: [
        'src/{page,finish,vite,nuxt,sveltekit,cli,worker}.ts',
        'scripts/*.ts',
        'e2e/*.{spec,test}.ts',
      ],
      project: ['src/**', 'scripts/**', 'e2e/*.ts', 'tests/**'],
    },
    site: { project: ['*.ts', '.vitepress/*.ts'] },
  },
  // `bun lint` は bun の中の命令
  ignoreBinaries: ['lint'],
} satisfies KnipConfig;
