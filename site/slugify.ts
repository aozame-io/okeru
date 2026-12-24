/** 見出しの id。docs/ の `#…` は GitHub で開けるように書くので、サイトも GitHub と同じ作り方にする（soroe と同じ） */
export const slugify = (heading: string): string =>
  heading
    .trim()
    .toLowerCase()
    .replaceAll(/[^\p{L}\p{M}\p{N}\p{Pc} -]/gu, '')
    .replaceAll(' ', '-');
