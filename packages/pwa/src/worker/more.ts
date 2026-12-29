/** What only some apps turn on. The worker of an app that turns on none of it has less.ts in its place. */
import { tidyKept } from './keep';
import { tidyVisited } from './visited';

export { answerSent } from './hold';
export { answerKept } from './keep';
export { answerShared } from './receive';
export { isIgnored, offlineAt, pageAt } from './routes';
export { copyOf, fileOfCopy, isVisited, keepPage, seen } from './visited';

export async function tidyData(): Promise<void> {
  await Promise.all([tidyKept(), tidyVisited()]);
}
