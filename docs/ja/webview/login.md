# ログインしたときに開く

パソコンにログインしたときに、アプリが開くようにできます。設定の画面にスイッチを置くなどして、先に本人に聞いてください。

```ts
import { opensAtLogin, setOpensAtLogin } from '@okeru/webview/page';

const box = document.querySelector<HTMLInputElement>('#at-login')!;
box.checked = await opensAtLogin();
box.addEventListener('change', () => {
  void setOpensAtLogin(box.checked, { hidden: true });
});
```

`hidden` を付けると、そのときは窓を出しません。アプリに戻る道として[トレイ](tray.md)が要るので、両方を使うと言っておきます。

```sh
npx @okeru/webview dist --id io.example.app --allow login --allow tray
```

- `opensAtLogin()` で、今どうなっているかが分かります。ブラウザでは、いつも `false` です
- `setOpensAtLogin(false)` で外します
- okeru を変更するたびに、この設定を入れて外すところまで確かめていますが、本当のログインはまだ試していません
