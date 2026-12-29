# どこでも効くキー

ほかのアプリが前にあっても、自分のアプリに届くキーです。窓の中だけのキーなら、ふつうのページと同じ `keydown` か、[メニュー](menus.md)の `key` を使います。

```ts
import { setShortcuts, showWindow } from '@okeru/webview/page';

const taken = await setShortcuts({ 'CmdOrCtrl+Shift+Space': showWindow });
if (taken.length > 0) console.warn(`Another app has ${taken.join(', ')}`);
```

使うことを、アプリを作るときに言っておきます。

```sh
npx @okeru/webview dist --id io.example.app --allow shortcuts
```

- `setShortcuts()` は、取れなかったキーを返します。ほかのアプリが先に使っているか、そういうキーが無いときです
- もう一度呼ぶと、前のものと入れ替わります。`setShortcuts({})` ですべて手放します
- 窓を隠していても効きます（[トレイ](tray.md)）
- Linux では X11 で効きます。Wayland には仕組みが無く、すべて断られます
- ブラウザでは、すべて取れなかったものとして返ります

キーは、使う人が変えられるようにしてください。自分のパソコンで空いていても、ほかの人の所では使われているかもしれません。
