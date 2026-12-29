/**
 * GitHub のリリースに載せる、新着情報の節（scripts/release.ts から使う。試験は tests/releaseNotes.test.ts）。
 * 入出力を持たない計算だけをここに置く。
 */

const GUIDE = 'https://aozame-io.github.io/okeru/';

/** 新着情報のページから、その版の節の中身を取り出す。無ければ undefined。リンクはガイドのサイトに向ける */
export function notesOf(page: string, version: string, folder: string): string | undefined {
  const section = page.split(/^## /mu).find((one) => one.startsWith(`${version}\n`));
  return section
    ?.slice(version.length)
    .trim()
    .replaceAll(/\]\((?<to>[^)]+)\)/gu, (_, to: string) => {
      const { href } = new URL(to, `${GUIDE}${folder}/whats-new`);
      return `](${to.includes('://') ? to : href.replace(/\.md(?=#|$)/u, '')})`;
    });
}
