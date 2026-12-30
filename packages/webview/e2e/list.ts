/** 本物の窓の試験の一覧。足す試験は、ここに 1 行書けば CI でも動く。`run.ts` が上から順に動かす */

/** CI で動かす 2 台のどちらか。遅いものが片方に寄らないように分ける。書かなければ両方で動く */
export type Half = '前半' | '後半';
export type Trial = {
  /** `e2e/<name>.ts` */
  name: string;
  what: string;
  half?: Half;
  /** この OS でだけ動かす */
  only?: NodeJS.Platform;
  /** 入れて消すなど、このパソコンを変える。名前で頼まれたときと、CI でだけ動かす */
  isChanging?: true;
  /** CI でだけ、直前に入れる物。前の試験は、無いパソコンで動くかも見ている */
  needs?: Partial<Record<NodeJS.Platform, readonly string[]>>;
};

/** カメラとマイクの代わりになる物と、録画に要る GStreamer のプラグイン */
const CAMERA =
  'gcc libc6-dev pipewire pipewire-pulse wireplumber pulseaudio-utils gstreamer1.0-tools gstreamer1.0-pipewire gstreamer1.0-plugins-good gstreamer1.0-plugins-bad';
/** Windows のインストーラーを作る NSIS */
const NSIS = `if (-not (Test-Path "\${env:ProgramFiles(x86)}\\NSIS\\makensis.exe")) { choco install nsis --yes --no-progress }`;

export const TRIALS: readonly Trial[] = [
  { name: 'window', half: '前半', what: '窓を開いて、読み書きする（速さも測る）' },
  { name: 'launch', half: '前半', what: '開いているアプリを、リンクやファイルでもう一度開く' },
  { name: 'keys', half: '前半', what: 'キーを打って、OS のファイルを選ぶ画面などを使う' },
  { name: 'find', half: '前半', what: 'ページの中の文字を検索する' },
  { name: 'upload', half: '前半', what: 'ファイルを選んで、マウスで落として、サーバーへ送る' },
  { name: 'system', half: '前半', what: '通知やクリップボードなど、OS の機能を使う' },
  {
    name: 'media',
    half: '前半',
    what: 'カメラ・マイク・画面を写し、録って保存する',
    needs: { linux: ['bun', 'scripts/apt.ts', ...CAMERA.split(' ')] },
  },
  // 動画の再生に要るプラグインを、media が入れる
  { name: 'playing', half: '前半', what: 'アプリに入れた動画と音を再生する' },
  { name: 'disk', half: '前半', what: 'パスを指定して、ファイルとフォルダーを使う（速さも測る）' },
  { name: 'fetch', half: '前半', what: 'CORS を許さないサーバーと話す' },
  { name: 'outside', half: '前半', what: '書いたサイトにだけつなぎ、iframe のサイトから守る' },
  { name: 'sites', half: '前半', what: '書いたサイトを、アプリの機能のない別の窓で開く' },
  { name: 'secrets', half: '前半', what: 'パスワードなどを OS の保管庫に入れて、取り出す' },
  { name: 'awake', half: '前半', what: 'スリープと画面が消えるのを止める' },
  {
    name: 'power',
    half: '前半',
    what: '電池・離席の時間・画面の一覧を読み、スリープの知らせを受け取る',
  },
  {
    name: 'menus',
    half: '前半',
    what: 'メニュー・トレイ・どこでも効くキー・ログインで開く設定を使う',
  },
  { name: 'paste', half: '前半', what: 'ほかのアプリに貼り付けて、OS の設定の画面を開く' },
  { name: 'recover', half: '後半', what: '画面を落としたり固まらせたりして、元に戻す' },
  { name: 'guide', half: '後半', only: 'darwin', what: 'Mac の設定の横に、許可の手順を出す' },
  { name: 'look', half: '後半', what: 'ウィンドウの見せ方とアイコンを変える' },
  { name: 'closing', half: '後半', what: 'ウィンドウを閉じても残り、戻せて、終われるか' },
  { name: 'devices', half: '後半', what: 'つながっている機器を探す' },
  { name: 'tabs', half: '後半', what: 'タブを渡し、ウィンドウの外へ出す' },
  { name: 'makers', half: '後半', what: 'アプリを作る人の試験の道具で、アプリを試す' },
  { name: 'dev', half: '後半', what: 'Vite の画面を窓に出して、書き換える' },
  { name: 'programs', half: '後半', what: 'コマンドとターミナルを動かす' },
  { name: 'helper', half: '後半', what: 'アプリに同梱したプログラムを、画面から呼ぶ' },
  { name: 'rust', half: '前半', what: 'Rust で書いた関数と、画面の関数が呼び合う' },
  { name: 'rustPage', half: '前半', what: '画面の Rust と、サイドカーの Rust が呼び合う' },
  {
    name: 'rustDev',
    half: '後半',
    what: 'Rust で書いた関数を、開発モードで入れ替え、アプリと一緒にビルドする',
  },
  { name: 'errorLog', half: '後半', what: 'エラーと異常終了をログに残す' },
  {
    name: 'install',
    half: '後半',
    isChanging: true,
    what: 'インストーラーを作り、入れて、使って、消す',
    needs: { win32: ['pwsh', '-NoProfile', '-Command', NSIS] },
  },
  {
    name: 'update',
    half: '後半',
    isChanging: true,
    what: '古い版のアプリを入れて、新しい版に入れ替わるのを見る',
  },
];
