import { defineConfig } from '@okeru/webview/config';

export default defineConfig({
  webview: {
    page: 'dist',
    id: 'io.github.aozame-io.okeru.editor',
    // any-command はターミナルのため。ページに悪いコードが混ざると何でもされるので、index.html に CSP を付けてある
    allow: { files: '開いたフォルダーのファイルを編集するため', 'any-command': '' },
    installer: { maker: 'okeru <okeru@example.com>' },
  },
});
