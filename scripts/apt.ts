/**
 * Actions の Ubuntu にパッケージを入れる。配布元が遅ければ、早めに見切って別の所から取る。
 * ふだんは 20 秒ほどで終わるが、GitHub の機械が使う配布元（Azure）が 1 秒 100 KB ほどまで遅くなり、
 * 10 分以上かかって時間切れになることがあった（2026-12-30）。止まりはしないので、apt の時間切れの設定では切れない。
 *
 *   bun scripts/apt.ts <パッケージ>...   入れる
 *   bun scripts/apt.ts                  入れずに、遅くない配布元を選ぶだけ（このあと playwright install --with-deps が自分で入れる）
 *
 * どの配布元から取っても、中身は apt が Ubuntu の署名で確かめる。ここでは確かめ方を変えない。
 * APT_PATIENCE（秒）は、切り替わるかを試すためのもの。
 */

/** 機械が使う配布元の一覧。遅いのは azure の行 */
const MIRRORS = '/etc/apt/apt-mirrors.txt';
/** 速さを見るためだけに取る物（約 7 MB） */
const SAMPLE = 'fonts-wqy-zenhei';

const packages = process.argv.slice(2);
const isQuick = { left: true };

/** Azure の配布元を外す。外したら true */
async function leave(): Promise<boolean> {
  if (!isQuick.left) return false;
  isQuick.left = false;
  // 残りが無くなる機械では変えない
  const { exitCode } = await Bun.$`grep -qv azure ${MIRRORS}`.quiet().nothrow();
  if (exitCode !== 0) return false;
  await Bun.$`sudo sed -i /azure/d ${MIRRORS}`;
  return true;
}

/** apt-get を動かし、`patience` 秒で終わらなければ、配布元を替えて続きから取る */
async function fetching(patience: number, args: string[]): Promise<void> {
  const limit = isQuick.left ? Number(process.env['APT_PATIENCE'] ?? patience) : 0;
  const { exitCode } = await Bun.$`sudo timeout ${limit} apt-get ${args}`.nothrow();
  if (exitCode === 0) return;
  if (!(await leave())) throw new Error(`apt-get ${args.join(' ')}: ${String(exitCode)}`);
  console.log(
    `::notice::配布元が遅い（${String(limit)} 秒で終わらない）か、答えない。別の所から取る`,
  );
  await Bun.$`sudo apt-get update`;
  await Bun.$`sudo apt-get ${args}`;
}

await fetching(30, ['update']);
if (packages.length === 0) {
  await fetching(15, ['install', '-y', '--download-only', '--reinstall', SAMPLE]);
} else {
  const install = ['install', '-y', '--no-install-recommends'];
  await fetching(45, [...install, '--download-only', ...packages]);
  await Bun.$`sudo apt-get ${[...install, ...packages]}`;
}
