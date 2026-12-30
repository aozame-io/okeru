/** For a word that was written wrong: the one that was probably meant. */

/** How many letters have to be added, taken away or changed, or two beside each other swapped. */
function stepsBetween(one: string, other: string): number {
  const first = Array.from({ length: other.length + 1 }, (_, at) => at);
  const { row } = one.split('').reduce(
    ({ row: above, before, last }, letter, down) => {
      const next = other.split('').reduce<number[]>(
        (made, wanted, at) => {
          const isSwapped = letter === other[at - 1] && last === wanted;
          return [
            ...made,
            Math.min(
              (made[at] ?? 0) + 1,
              (above[at + 1] ?? 0) + 1,
              (above[at] ?? 0) + (letter === wanted ? 0 : 1),
              isSwapped ? (before[at - 1] ?? 0) + 1 : Infinity,
            ),
          ];
        },
        [down + 1],
      );
      return { row: next, before: above, last: letter };
    },
    { row: first, before: first, last: '' },
  );
  return row.at(-1) ?? 0;
}

/** Nothing where none is like it. A short word may differ in one letter, and a longer one in two. */
export function nearest(word: string, all: readonly string[]): string | undefined {
  const small = word.toLowerCase();
  const most = word.length < 5 ? 1 : 2;
  const [near] = all
    .map((name) => ({ name, steps: stepsBetween(small, name.toLowerCase()) }))
    .filter(({ steps }) => steps <= most)
    .toSorted((one, other) => one.steps - other.steps);
  return near?.name;
}

/** To put behind what is wrong. */
export function didYouMean(
  word: string,
  all: readonly string[],
  as = (name: string) => name,
): string {
  const near = nearest(word, all);
  return near === undefined ? '' : `. Did you mean ${as(near)}?`;
}
