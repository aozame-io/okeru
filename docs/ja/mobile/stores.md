# ストアへの公開

`@okeru/mobile` が作るのはプロジェクトまでです。アプリへの署名とストアへの提出は、Xcode と Android Studio で行います。このパッケージで作ったアプリをストアに提出できるかは、[まだ確認していません](introduction.md#動作確認の範囲)。

## 始める前に

- App Store で公開するには、[Apple Developer Program](https://developer.apple.com/programs/) への登録が必要です
- Google Play で公開するには、[Play Console](https://play.google.com/console/) のアカウントが必要です
- 自分の iPhone で試すだけなら、Apple Account があれば十分です。Xcode で自分の Personal Team を選びます。この方法で入れたアプリは [7 日で使えなくなります](https://developer.apple.com/support/compare-memberships/)

[Web サイトをアプリで包んだだけのもの](https://developer.apple.com/app-store/review/guidelines/#minimum-functionality)は、Apple の審査を通りません。オフラインでも役に立ち、アプリらしく使えるものにしてください。

## 多言語対応

アプリ名はマニフェストに、カメラなどを使う理由は設定ファイルに、言語ごとに指定します。

```json
{ "lang": "en", "name": "Notes", "name_localized": { "ja": "メモ" } }
```

```ts
// okeru.config.ts
import { defineConfig } from '@okeru/mobile/config';

export default defineConfig({
  mobile: {
    id: 'io.example.app',
    allow: { camera: { en: 'To take photos for your notes', ja: 'メモに付ける写真を撮るため' } },
  },
});
```

端末の言語に合わせて表示され、当てはまる言語がなければ英語になります。英語を指定していないアプリ名は、マニフェストの `name` になります。アイコンの下の短い名前は、`short_name_localized` で指定できます。説明文など、ストアに表示する内容は、各ストアの管理画面で入力します。

## App Store

1. [設定](api/index.md)の `team` に自分のチームを指定します。Xcode で毎回選ぶ必要がなくなります
2. `mobile/ios/App.xcodeproj` を Xcode で開きます
3. Any iOS Device を選び、Product > Archive を実行します
4. Distribute App を選びます

## Google Play

1. `mobile/android` を Android Studio で開きます
2. Build > Generate Signed App Bundle を選びます
3. 署名用の鍵を作り、`mobile` の外に保管します。`mobile` の中身は毎回作り直されるためです。鍵は、新しいバージョンを出すたびに必要です
4. できたファイルを Play Console でアップロードします

## 新しいバージョンを出す

どちらのストアでも、アップロードするたびにビルド番号を大きくする必要があります。ビルド番号は `package.json` のバージョンから作られるので、バージョンを上げてビルドし、プロジェクトを作り直してください。同じバージョンをもう一度アップロードする場合は、`build` に前より大きい番号を指定します。
