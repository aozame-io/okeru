# つながっている機器

同じネットワークにある機器、[USB でつながっている機器](#usb-の機器)、[Bluetooth でペアリングした機器](#bluetooth-の機器)を調べられます。

## ネットワークの機器

プリンターやテレビなど、同じネットワークにある機器を見つけられます。

```ts
import { networkDevices } from '@okeru/webview/page';

const printers = await networkDevices('_ipp._tcp');
printers.forEach(({ name, address, port }) => console.log(name, address, port));
```

アプリの作成時に、`network` の権限と、探す機器の種類を指定します。ページから探せるのは、ここで指定した種類だけです。

```sh
bunx @okeru/webview dist --id io.example.app --allow "network=To find your printer" --service _ipp._tcp
```

[okeru.config.ts](api/config.md) では次のように書きます。

```ts
import { defineConfig } from '@okeru/webview/config';

export default defineConfig({
  webview: {
    page: 'dist',
    id: 'io.example.app',
    allow: { network: 'To find your printer' },
    services: ['_ipp._tcp'],
  },
});
```

### 機器の種類

見つかるのは、mDNS / DNS-SD（Bonjour とも呼ばれます）で自分の存在を知らせている機器だけです。ネットワークのアドレスを順番に調べることはありません。種類の名前は、機器の説明書や [IANA の一覧](https://www.iana.org/assignments/service-names-port-numbers/service-names-port-numbers.xhtml)で確認できます。

| 種類               | 機器の例                           |
| ------------------ | ---------------------------------- |
| `_ipp._tcp`        | プリンター                         |
| `_googlecast._tcp` | Google Cast に対応したテレビなど   |
| `_airplay._tcp`    | AirPlay に対応したテレビなど       |
| `_http._tcp`       | Web の画面を持つ機器               |
| `_ssh._tcp`        | SSH で接続できるパソコンやサーバー |

### 機器の情報

| 項目      | 内容                                                                                  |
| --------- | ------------------------------------------------------------------------------------- |
| `name`    | 機器の名前。例: `居間のプリンター`                                                    |
| `host`    | ネットワークでの名前。例: `printer.local`                                             |
| `address` | IP アドレス。例: `192.168.1.20`                                                       |
| `port`    | ポート番号                                                                            |
| `details` | 機器が知らせているそのほかの情報。項目は種類によって異なる。例: `{ rp: 'ipp/print' }` |

名前や情報は、機器が自分で名乗っているものです。同じネットワークにいる人なら誰でも偽の機器を名乗れるため、本物かどうかの確認には使わないでください。

### 探す時間

3 秒間探してから、見つかった機器をまとめて返します。時間は `networkDevices('_ipp._tcp', { wait: 5000 })` のように、100 から 30000 ミリ秒の間で変更できます。増えた機器や減った機器を知るには、もう一度呼び出します。

### 許可と必要なもの

- **macOS**: macOS 15 以降では、最初に探したときに、ローカルネットワークへのアクセスを許可するかをユーザーに確認します。`--allow` の `=` のあとの文が表示されます。拒否されている場合は `NotAllowedError` になります。回答があるまでは、`NotAllowedError` になるか、空の一覧を返します。許可したあとで、もう一度探せるようにしてください。設定は「システム設定」の「プライバシーとセキュリティ」→「ローカルネットワーク」で変更できます
- **Windows**: Windows 10 以降で使えます
- **Linux**: [Avahi](https://avahi.org/) が必要です。動いていない場合は `InvalidStateError` になります。`.deb` のインストーラーは、Avahi を推奨パッケージに指定します
- **ブラウザ**: 常に空の一覧を返します

### 見つけた機器との通信

機器と通信するには、[`--connect local`](connect.md) を指定します。[`appFetch()`](fetch.md) では、見つかったすべての機器と通信できます。ページの `fetch()` で通信できるのは、ホスト名が `.local` で終わる機器のうち、ほかのサイトからのアクセスを許可しているものだけです。許可していることは、機器のレスポンスの `Access-Control-Allow-Origin` ヘッダーで示されます。市販の機器の多くはこのヘッダーを返さないため、`appFetch()` を使ってください。

## USB の機器

パソコンに USB でつながっている機器の一覧を取得できます。アプリの作成時に、`usb` の権限を指定します。macOS、Windows、Linux のどれでも、ユーザーへの確認は表示されません。

```ts
import { usbDevices } from '@okeru/webview/page';

const devices = await usbDevices();
// [{ name: 'USB Keyboard', maker: 'Logitech', vendorId: 0x046d, productId: 0xc31c }]
```

```sh
bunx @okeru/webview dist --id io.example.app --allow usb
```

| 項目        | 内容                                                        |
| ----------- | ----------------------------------------------------------- |
| `name`      | 製品名。機器が名前を持たない場合は空の文字列                |
| `maker`     | メーカー名。機器が持たない場合と、Windows では空の文字列    |
| `vendorId`  | メーカーの番号。16 進数で書かれることが多い（`0x046d`）     |
| `productId` | 製品の番号。`vendorId` と組み合わせると、どの製品かがわかる |

- パソコンに内蔵されたカメラなど、内部で USB につながっている機器も含まれます。USB ハブは含まれません
- 機器ごとのシリアル番号は、ユーザーの特定に使えてしまうため返しません
- 抜き差しを知るには、もう一度呼び出します
- 取得できるのは一覧だけで、USB の機器とのデータの送受信には対応していません
- ブラウザでは、常に空の一覧を返します

## Bluetooth の機器

ユーザーがパソコンとペアリングした機器の一覧と、今つながっているかどうかを取得できます。アプリの作成時に、`bluetooth` の権限を指定します。

```ts
import { bluetoothDevices } from '@okeru/webview/page';

const devices = await bluetoothDevices();
// [{ name: 'Living room speaker', connected: true }]
```

```sh
bunx @okeru/webview dist --id io.example.app --allow "bluetooth=To show whether your headphones are connected"
```

| 項目        | 内容                      |
| ----------- | ------------------------- |
| `name`      | OS の設定に表示される名前 |
| `connected` | 今つながっていれば `true` |

- **macOS**: 最初に呼び出したときに、Bluetooth の使用を許可するかをユーザーに確認します。`--allow` の `=` のあとの文が表示されます。回答を最大 1 分間待ち、拒否された場合と回答がなかった場合は `NotAllowedError` になります。設定は「システム設定」の「プライバシーとセキュリティ」→「Bluetooth」で変更できます
- **Windows**: ユーザーへの確認は表示されません
- **Linux**: [BlueZ](https://www.bluez.org/) が必要です。多くのデスクトップ環境に入っています。ない場合は空の一覧を返します。ユーザーへの確認は表示されません
- 近くにあるだけの機器は含まれません。新しい機器とのペアリングは、OS の設定で行います
- 機器のアドレスは、ユーザーの特定に使えてしまうため返しません
- 接続や切断を知るには、もう一度呼び出します
- 取得できるのは一覧だけで、Bluetooth の機器とのデータの送受信には対応していません
- ブラウザでは、常に空の一覧を返します
