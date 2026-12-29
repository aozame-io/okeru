export const pause = (long: number): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, long);
  });

const LONGEST = 20_000;
/** What came of it, or the name of what went wrong. */
export async function outcome(task: () => Promise<unknown>): Promise<unknown> {
  const late = new Promise((resolve) => {
    setTimeout(() => resolve('nothing'), LONGEST);
  });
  try {
    return await Promise.race([task(), late]);
  } catch (error) {
    return error instanceof Error ? error.name : error;
  }
}
