/** What an app has written into its file with errors (`host/src/app/log.rs`). */
import { join } from 'node:path';

export type Noted = { title: string; text: string };
/** `kept`: where the app stores things. */
export async function errorLogOf(kept: string): Promise<Noted[]> {
  const file = Bun.file(join(kept, 'errors.log'));
  if (!(await file.exists())) return [];
  const all = await file.text();
  return all
    .split(/^\[[\d:TZ-]+\] /mu)
    .slice(1)
    .map((one) => {
      const [title = '', ...text] = one.split('\n');
      return { title, text: text.join('\n').trimEnd() };
    });
}
