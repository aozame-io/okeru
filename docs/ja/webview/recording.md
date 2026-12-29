# 録画と録音

カメラ・マイク・画面の録画と録音には、ブラウザと同じ API（`getUserMedia()`、`getDisplayMedia()`、`MediaRecorder`）を使います。okeru 専用の API はありません。アプリを作成するときに、使う機能を指定してください。

```sh
bunx @okeru/webview dist --id io.example.app --allow "camera=To record you" --allow "microphone=To record your voice"
```

## 録画してファイルに保存する

ボタンを押すとカメラの映像と音声の録画を始め、もう一度押すと録画を終えて、保存先を選ぶダイアログを表示する例です。

```html
<button id="record">Record</button>
```

```ts
const button = document.querySelector<HTMLButtonElement>('#record')!;
let recorder: MediaRecorder | undefined;

button.addEventListener('click', async () => {
  if (recorder?.state === 'recording') {
    recorder.stop();
    return;
  }
  const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
  const parts: Blob[] = [];
  const film = new MediaRecorder(stream, { mimeType: 'video/mp4' });
  recorder = film;
  film.addEventListener('dataavailable', ({ data }) => parts.push(data));
  film.addEventListener('stop', () => {
    stream.getTracks().forEach((track) => track.stop());
    button.textContent = 'Record';
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob(parts, { type: film.mimeType }));
    link.download = 'film.mp4';
    link.click();
  });
  film.start();
  button.textContent = 'Stop';
});
```

- `track.stop()` を呼び出さないと、録画が終わってもカメラがオンのままになります
- **音声だけを録音する:** `getUserMedia()` に `{ audio: true }` を渡し、`mimeType` を `audio/mp4` に、ファイル名を `sound.m4a` などに変更します
- **画面を録画する:** `getUserMedia()` の代わりに `getDisplayMedia({ video: true })` を使い、作成時に `--allow screen` を追加します。録画する画面やウィンドウは、ユーザーが選択します。`getDisplayMedia()` は、クリックやキー入力の処理の中で呼び出す必要があります
- **録画中の映像を表示する:** `muted` と `autoplay` を付けた `<video>` の `srcObject` に、`stream` を設定します

3 つの OS で共通して使う形式は `video/mp4` と `audio/mp4` です。ほかの形式を使う場合は、先に `MediaRecorder.isTypeSupported()` で対応を確認してください。

同じ `video/mp4` でも、中の圧縮方式は OS で異なります。テストでは、macOS は H.264 と AAC、Windows は VP9 と Opus でした。録画したファイルをほかのアプリやサーバーに渡す場合は、VP9 と Opus の MP4 も扱えるかを確認してください。使われた方式は、録画後の `film.mimeType` で分かります。

## エラーの処理

`getUserMedia()` と `getDisplayMedia()` が失敗した理由は、エラーの `name` で分かります。

| `name`            | 理由                                                                            | 対処の例                             |
| ----------------- | ------------------------------------------------------------------------------- | ------------------------------------ |
| `NotAllowedError` | ユーザーまたは OS が許可しなかった。または、作成時に `--allow` を指定していない | OS の設定で許可する方法を案内する    |
| `NotFoundError`   | パソコンにカメラまたはマイクがない                                              | カメラやマイクなしで続ける方法を示す |

`--allow` を指定していないアプリでは、カメラ・マイク・画面のいずれも使えません。ユーザーが許可することもできません。

## Linux での注意点

録画と録音には GStreamer のプラグインが必要ですが、Ubuntu には標準で入っていません。[`okeru-webview installer`](installer.md) で作成した `.deb` を `apt` でインストールすると、プラグインも一緒にインストールされます。ほかの方法で配布する場合は、次のコマンドをアプリのユーザーに案内してください。

```sh
sudo apt install gstreamer1.0-plugins-bad gstreamer1.0-pipewire
```

プラグインがない場合、`MediaRecorder.isTypeSupported('video/mp4')` は `false` を返します。Ubuntu 24.04 の WebView（WebKitGTK 2.52）には、次の違いもあります。

- 1 秒未満の録画は空になります。1 秒以上の録画でも、最後の 1 秒ほどが欠けることがあります。少し長めに録画してください
- ファイルに記録される再生時間が、実際と異なることがあります。その場合も、最後まで再生できます
- 画面の録画には、GNOME や KDE のような画面共有に対応したデスクトップ環境と、GPU が必要です。デスクトップ環境の応答が遅いと `OverconstrainedError` で失敗することがあるため、もう一度試せるようにしてください

## 動作確認の範囲

テストでは、実際のウィンドウで録画してファイルに保存し、映像と音声が入っていることを確認しています。CI の環境には実物のカメラやマイクがないため、代わりのものを使っています。

| OS             | 確認した内容                                                                                                                                                                                |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Linux（x64）   | OS に用意した仮のカメラとマイクで、映像と音声、録画、保存、`--allow` を指定していない場合の拒否、カメラやマイクがない場合のエラーを確認。画面の録画は、許可と拒否だけを確認し、映像は未確認 |
| macOS、Windows | WebView に組み込まれたテスト用のカメラとマイクで、映像と音声、録画、保存、画面の録画、`--allow` を指定していない場合の拒否を確認。Windows では、カメラやマイクがない場合のエラーも確認      |

**まだ確認していない項目:** 実物のカメラとマイク、macOS や Windows がユーザーに許可を求める動作、共有する画面をユーザーが選ぶ動作。
