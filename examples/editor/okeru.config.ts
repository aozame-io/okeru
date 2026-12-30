import { defineConfig } from '@okeru/webview/config';

export default defineConfig({
  wasm: ['search'],
  webview: {
    page: 'dist',
    id: 'io.github.aozame-io.okeru.editor',
    // any-command はターミナルのため。ページに悪いコードが混ざると何でもされるので、index.html に CSP を付けてある
    allow: { files: '開いたフォルダーのファイルを編集するため', 'any-command': '' },
    // Mac で、後ろのウィンドウのタブも 1 回でつかめるように
    clickThrough: true,
    installer: { maker: 'okeru <okeru@example.com>' },
  },
});
