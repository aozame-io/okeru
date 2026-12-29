# ログイン時の自動起動

ユーザーがパソコンにログインしたときに、アプリを自動で起動できます。設定画面にスイッチを用意するなどして、先にユーザーの同意を得てください。

```ts
import { opensAtLogin, setOpensAtLogin } from '@okeru/webview/page';

const box = document.querySelector<HTMLInputElement>('#at-login')!;
box.checked = await opensAtLogin();
box.addEventListener('change', () => {
  void setOpensAtLogin(box.checked, { hidden: true });
});
```

`hidden` を指定すると、自動起動のときにウィンドウを表示しません。その場合は[トレイ](tray.md)からアプリを操作することになるため、自動起動に必要な `login` に加えて `tray` の権限も指定します。`hidden` を使わない場合は `login` だけで十分です。

```sh
bunx @okeru/webview dist --id io.example.app --allow login --allow tray
```

- `opensAtLogin()` は、現在の設定を返します。ブラウザでは常に `false` です
- `setOpensAtLogin(false)` を呼び出すと、自動起動を解除します
- 自動起動の登録と解除は、npm に公開する前の[動作確認](introduction.md#動作確認の範囲)に含まれています。ただし、実際にログインしたときの起動はまだ確認していません
