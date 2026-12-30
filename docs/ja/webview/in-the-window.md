# ウィンドウで使える機能

専用の API を新しく覚える必要はありません。Chrome や Edge でインストールした Web アプリが使える機能を、同じ名前の API で使えます。OS の WebView が対応していないものは、okeru が補います。

| ページで使う API など                                                           | ウィンドウでの動作                                                                                                    |
| ------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| `showOpenFilePicker()`、`showSaveFilePicker()`                                  | OS のファイル選択ダイアログを表示する                                                                                 |
| ファイルの `getFile()`、`createWritable()`                                      | 選択されたファイルを読み書きする。ファイルの途中への書き込みにも対応する（`seek`、`truncate`、`keepExistingData`）    |
| `showDirectoryPicker()`                                                         | ユーザーが選択したフォルダーを返す。フォルダー内のすべてのファイルを読み書きできる                                    |
| `launchQueue`                                                                   | ユーザーがこのアプリで開いたファイルや[リンク](links.md)を渡す                                                        |
| `beforeunload`                                                                  | 失われる内容がある場合に、閉じる前に確認する                                                                          |
| `pagehide`                                                                      | ウィンドウを閉じる直前に発生する。ここで `localStorage` に書き込んだ内容は保存される                                  |
| `download` 属性の付いた、`blob:` または `data:` の URL へのリンク               | 保存先を選ぶダイアログを表示する                                                                                      |
| `document.title`                                                                | ウィンドウのタイトルとして表示する                                                                                    |
| クリックで実行される、アプリ内のページへの `window.open()` と `target="_blank"` | 別のウィンドウで開く                                                                                                  |
| `window.close()`                                                                | ウィンドウを閉じる。`beforeunload` と同じように、閉じる前に確認する                                                   |
| `alert()`、`confirm()`、`print()`                                               | macOS の WebView は対応していないが、okeru が補うため使える                                                           |
| `resizeTo()`、`moveTo()`、`requestFullscreen()`                                 | [ウィンドウの大きさと位置](window-and-icon.md)を変更する                                                              |
| ほかのサイトを表示する `<iframe>`                                               | [`connect`](connect.md#iframe-にほかのサイトを表示する) に指定したサイトを表示する                                    |
| ほかのサイトへのリンク                                                          | ブラウザで開く。`sites` に指定したサイトは、[別のウィンドウで開く](connect.md#ほかのサイトをアプリのウィンドウで開く) |
| アプリに含まれる動画や音声                                                      | 再生する。macOS と Windows では再生する部分だけを、[Linux ではファイル全体を読み込む](#linux-での動画と音声)          |

ウィンドウは、前回閉じたときと同じ位置とサイズで開きます。

`<input type="file">` で選択したファイルや、ウィンドウにドロップしたファイル（`drop`）は、ブラウザと同じように受け取れます。`FormData` に追加し、`fetch()` で自分のサーバーに送信してください。送信の進捗を表示する場合は `XMLHttpRequest` を使います。次の 4 点に注意してください。

- 送信先のサーバーを [`connect`](connect.md) に指定する必要があります
- リクエストのオリジンは `app://localhost`（Windows では `http://app.localhost`）です。サーバー側で、このオリジンを CORS で許可する必要があります。許可できない場合は、[`appFetch()`](fetch.md) を使います
- `<form action="https://…">` の送信は、ウィンドウをほかのサイトに移動させてしまうため、動作しません。`fetch()` を使ってください
- ドロップされたファイルは読み取り専用です。同じファイルに書き込む場合は、ユーザーに `showOpenFilePicker()` で選択してもらってください

ページがアクセスできるのは、ユーザーが選択またはドロップしたファイル、選択したフォルダー、このアプリで開いたファイルだけです。ファイルの保存場所も、ページには伝わりません。[`files`](disk.md) を指定したアプリだけは、パスを取得したり、指定したフォルダーにアクセスしたりできます。

## Linux での動画と音声

アプリに含まれる動画や音声は、`<video src="/film.webm">`、`<source>`、`new Audio('/click.wav')` のように、ブラウザと同じ書き方で再生できます。多くのバージョンの WebKitGTK は、アプリに含まれるファイルをそのままでは再生できません。そのため okeru がファイルを読み込み、要素に渡しています。次の 4 点に注意してください。

- ファイル全体をメモリーに読み込んでから再生します。okeru のテストでは、210 MB の動画の再生が始まるまでに約 3 秒かかりました。大きい動画には `preload="none"` を指定してください。再生するときまで読み込まれません
- ページに独自の `Content-Security-Policy` を設定している場合は、`media-src 'self' blob:` を許可してください。許可がないと要素でエラーが発生し、追加する内容がコンソールに表示されます
- `<iframe>` に表示したアプリ内のページには対応していません。ウィンドウに直接表示したページで再生してください
- WebM は、どの Linux でも再生できます。必要なプラグインが WebKitGTK と一緒にインストールされるためです。H.264 の MP4 には別のパッケージが必要です。Ubuntu と Debian では `gstreamer1.0-libav` です

macOS にも違いが 1 つあります。アプリに含まれる動画を `<canvas>` に描画すると、その内容は読み取れなくなり、`getImageData()` が `SecurityError` になります。

## ページの中を検索する

macOS では Command + F、Windows と Linux では Ctrl + F を押すと、ブラウザと同じようにページの中の文字を検索できます。コードを書く必要はありません。検索バーは、macOS と Linux ではページの外側に、Windows ではページの右上に重ねて表示されます。

| キー                                                                | 動作           |
| ------------------------------------------------------------------- | -------------- |
| Enter、macOS では Command + G、Windows と Linux では Ctrl + G か F3 | 次の結果に進む |
| Shift を押しながら同じキー                                          | 前の結果に戻る |
| Esc                                                                 | 検索を終了する |

アプリ独自の検索がある場合は、ブラウザと同じように `keydown` で `preventDefault()` を呼び出すと、検索バーは表示されません。

```ts
addEventListener('keydown', (event) => {
  const isFind = event.key === 'f' && (event.metaKey || event.ctrlKey);
  if (!isFind) return;
  event.preventDefault();
  document.querySelector<HTMLInputElement>('#search')?.focus();
});
```

- CodeMirror のように、同じキーで検索を開くエディターは、そのまま使えます
- [メニュー](menus.md)の項目に `key: 'CmdOrCtrl+F'` を指定すると、検索バーを開く代わりに、その項目が実行されます
- メニューから検索バーを開くには、項目に `role: 'find'` を指定します
- 検索の対象は、ページに描画されている文字です。長いリストをスクロールに合わせて少しずつ描画している場合、まだ描画していない行は見つかりません
