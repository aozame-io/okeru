import { defineConfig } from '@okeru/webview/config';

export default defineConfig({
  webview: {
    page: 'dist',
    id: 'io.github.aozame-io.okeru.editor',
    allow: { files: '開いたフォルダーのファイルを編集するため' },
    installer: { maker: 'okeru <okeru@example.com>' },
  },
});
