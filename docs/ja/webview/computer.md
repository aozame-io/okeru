# パソコンの情報

`systemInfo()` は、アプリを実行している OS の情報を返します。OS によって案内する手順や使える機能が違うときに、表示を切り替えられます。

```ts
import { systemInfo } from '@okeru/webview/page';

const system = await systemInfo();
if (system?.os === 'macos') {
  console.log(system.name, system.version, system.cpu); // macOS 27.3 arm64
}
```

| プロパティ | 内容                                                                                                                                             |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| `os`       | `'macos'`、`'windows'`、`'linux'` のいずれか                                                                                                     |
| `name`     | OS の名前。`macOS`、`Windows 11 Pro`、`Ubuntu` など                                                                                              |
| `version`  | OS のバージョン。`27.3`、`10.0.26200`、`24.04` など。Windows 11 も `10.0` で始まる。Arch Linux のようにバージョンのない Linux では空文字列       |
| `cpu`      | CPU の種類。Apple シリコンなどは `'arm64'`、Intel などは `'x64'`。別の CPU 向けのアプリを変換して実行している場合も、パソコンの CPU の種類になる |

- `--allow` の指定は必要ありません。パソコンの名前など、個人にかかわる情報は含みません
- ブラウザでは `null` を返します
- WebView で特定の機能を使えるかどうかは、バージョンではなく、`'Notification' in window` のように機能の有無で判定してください
