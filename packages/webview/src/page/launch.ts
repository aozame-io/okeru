/** What the app was opened with, as Chrome and Edge give it to an installed app: `launchQueue`. */
import { ask } from './ask';
import { GivenFile } from './files';
import { launchedIn } from './given';

type Launch = {
  /** The page that is to show it. With `focus-existing` in the manifest, the window has another one, and this is all that tells of it. */
  readonly targetURL: string;
  readonly files: readonly GivenFile[];
};
type Consumer = (launch: Launch) => void;

let consumer: Consumer | undefined;
let isNew = true;
/** One after another, so that they come in the order in which the person opened them. */
let line = Promise.resolve();

async function take(): Promise<void> {
  const answer = await ask('launched', JSON.stringify(isNew));
  isNew = false;
  const launches = await launchedIn(answer);
  launches.forEach(({ target, files }) => {
    const { href } = new URL(target, location.origin);
    try {
      consumer?.({ targetURL: href, files: files.map((file) => new GivenFile(file)) });
    } catch (error) {
      // Its own mistake must not keep the next one away
      reportError(error);
    }
  });
}
async function takeAfter(before: Promise<void>): Promise<void> {
  await before;
  try {
    await take();
  } catch (error) {
    reportError(error);
  }
}
/** The window calls it when there is more. Until somebody wants it, the window keeps it. */
export function okeruLaunched(): void {
  if (consumer !== undefined) line = takeAfter(line);
}
export const launchQueue = {
  setConsumer(wanted: Consumer): void {
    consumer = wanted;
    okeruLaunched();
  },
};
