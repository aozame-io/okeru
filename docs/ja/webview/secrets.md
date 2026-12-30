# パスワードやトークンの保存

パスワードやサーバーから受け取ったトークンを `localStorage` に保存するのは避けてください。`localStorage` の実体はファイルなので、同じユーザーが実行するほかのプログラムからも読み取れます。代わりに、各 OS が用意している保管場所を使えます。

```ts
import { getSecret, setSecret } from '@okeru/webview/page';

const signIn = (token: string) => setSecret('token', token);
const signedInWith = () => getSecret('token');
const signOut = () => setSecret('token', null);
```

`getSecret()` は、保存した値がなければ `undefined` を返します。削除するには、`setSecret()` に `null` を渡します。

アプリの作成時に `secrets` の権限を指定します。

```sh
bunx @okeru/webview dist --id io.example.app --allow secrets
```

| OS      | 保存先                                                               | ほかのプログラムからの読み取り                                       |
| ------- | -------------------------------------------------------------------- | -------------------------------------------------------------------- |
| macOS   | ユーザーのキーチェーン                                               | ユーザーが許可した場合だけ可能                                       |
| Windows | 資格情報マネージャー                                                 | 同じユーザーが実行するプログラムなら可能                             |
| Linux   | GNOME Keyring など、デスクトップ環境のキーリング（`libsecret` 経由） | キーリングのロック解除後は、同じユーザーが実行するプログラムなら可能 |

- 読み書きできるのは、そのアプリが保存した値だけです。値は、アプリの `--id` で区別されます
- 保存できるのは、1 件につき 2560 バイトまでです（Windows の上限に合わせています）。大きなデータは、暗号化してファイルに保存し、その鍵だけをここに保存してください
- 保管場所のロックを解除するため、OS がユーザーに確認を求めることがあります。ユーザーが拒否すると、`setSecret()` は `NotAllowedError` で失敗します。Linux の `getSecret()` は、この場合に `undefined` を返します
- キーリングのない Linux では、`NotSupportedError` で失敗します。別の場所に平文で保存することはありません。そのつど、ユーザーにパスワードを入力してもらってください
- macOS 向けのアプリには[署名](signing.md)してください。証明書で署名していないと、アップデート後に別のアプリとみなされ、ユーザーに再び確認を求めることがあります
- アプリをアンインストールしても、保存した値は残ります。ユーザーがサインアウトするときに削除してください
- ブラウザでは、`setSecret()` は何も保存せず、`getSecret()` は常に `undefined` を返します。ブラウザでは、サーバーが発行する Cookie を使ってください

## 本人確認が通ったときだけ取り出す

`verify` を指定して保存した値は、OS による本人確認（指紋、顔、PIN、パスワード）が済むまで取り出せません。確認は、`getSecret()` を呼び出すたびに行われます。

```ts
import { getSecret, setSecret } from '@okeru/webview/page';

const keepToken = (token: string) => setSecret('bank', token, { verify: 'show your account' });
const takeToken = () => getSecret('bank');
```

```sh
bunx @okeru/webview dist --id io.example.app --allow secrets --allow identity
```

[`verifyPerson()`](verify.md) は、アプリの画面で確認するだけの機能です。一方、`verify` を指定した値は暗号化され、復号に使う鍵は、OS が本人を確認するまで使えません。そのため、ほかのプログラムが保存先を読み取っても、本人確認なしでは元の値を取り出せません。

| OS      | 暗号化に使う鍵               | 確認のタイミング                                | 確認画面の文         |
| ------- | ---------------------------- | ----------------------------------------------- | -------------------- |
| macOS   | Secure Enclave の中の鍵      | `getSecret()` のとき                            | `verify` に渡した文  |
| Windows | Windows Hello のアプリ用の鍵 | `setSecret()` と `getSecret()` のとき           | Windows の決まった文 |
| Linux   | 非対応                       | `setSecret()` が `NotSupportedError` で失敗する | なし                 |

- ユーザーがキャンセルしたときや、本人と確認できなかったときは、`NotAllowedError` で失敗します。保存した値は残るので、もう一度試せるようにしてください
- 指紋や PIN などが未設定のパソコンでは、`setSecret()` が `NotSupportedError` で失敗し、値は保存されません。使えるかどうかは、`canVerifyPerson()` で事前に確認できます
- 保存できるのは 2048 バイトまで、`verify` に渡す文は 100 文字までです
- 値を取り出せるのは、保存したパソコンだけです。Windows Hello を設定し直した場合や、別のパソコンに移した場合は、`getSecret()` が失敗します。トークンのように取得し直せるものだけを保存し、データを復号する唯一の鍵は保存しないでください
- 取り出した値は、ページの中ではほかの文字列と同じように扱われます。必要になってから取り出し、使い終わったらすぐに手放してください

実際の指紋、顔、PIN を使った確認は、まだ行っていません。Windows での暗号化と復号は、Windows Hello を使わないテストだけを行っています。

## 守れない範囲

この機能は、ほかのプログラムや、ファイルを手に入れた第三者から値を守るためのものです。アプリのページに悪意のあるコードが入り込んだ場合は、そのコードからも値を読み取れます。
