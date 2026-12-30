/** mise.toml を比べる。タスクの説明を直しただけで、窓やブラウザの試験をやり直さないように。 */

type Tasks = Record<string, unknown>;

function split(text: string): { tasks: Tasks; rest: object } {
  const { tasks = {}, ...rest } = Bun.TOML.parse(text) as { tasks?: Tasks };
  return { tasks, rest };
}

/** 道具の版・設定・フックが同じで、`isApart` のほかのタスクも同じか */
export function sameMise(before: string, now: string, isApart: (task: string) => boolean): boolean {
  const [a, b] = [split(before), split(now)].map(({ tasks, rest }) => ({
    rest,
    tasks: Object.fromEntries(
      Object.entries(tasks).filter(([, task]) => !isApart(JSON.stringify(task))),
    ),
  }));
  return Bun.deepEquals(a, b);
}
