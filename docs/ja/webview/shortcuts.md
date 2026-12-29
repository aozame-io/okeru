# グローバルショートカット

ほかのアプリを使っているときでも反応する、ショートカットキーです。ウィンドウの中だけで使うキーには、通常の Web ページと同じ `keydown` か、[メニュー](menus.md)の `key` を使います。

```ts
import { setShortcuts, showWindow } from '@okeru/webview/page';

const taken = await setShortcuts({ 'CmdOrCtrl+Shift+Space': showWindow });
if (taken.length > 0) console.warn(`Another app has ${taken.join(', ')}`);
```

グローバルショートカットを使うには、アプリの作成時に権限を指定します。

```sh
bunx @okeru/webview dist --id io.example.app --allow shortcuts
```

- `setShortcuts()` は、登録できなかったキーを返します。ほかのアプリがすでに使っているか、存在しないキーを指定した場合です
- もう一度呼び出すと、それまでの設定が置き換わります。`setShortcuts({})` を呼び出すと、すべて解除されます
- ウィンドウを隠している間も使えます（[トレイ](tray.md)）
- Linux では、X11 でのみ使えます。Wayland にはこの機能を実現する仕組みがないため、すべて登録できません
- ブラウザでは、すべて登録できなかったキーとして返されます

キーの割り当ては、ユーザーが変更できるようにしてください。自分のパソコンで空いているキーでも、ユーザーの環境ではほかのアプリが使っていることがあります。
