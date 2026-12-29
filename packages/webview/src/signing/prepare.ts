/**
 * `okeru-webview signing`: what is still missing before an app can be signed. It does what a program can do, and says the rest. Nothing
 * is asked, so it is run again after each step, and what is done stays done.
 */
import { prepareMac } from './prepareMac';
import { prepareWindows } from './prepareWindows';

export type Told = { issuer?: string; github?: string };
export type Step = { done: boolean; what: string; how?: readonly string[] };

export async function prepare(files: readonly string[], told: Told): Promise<string> {
  if (process.platform === 'darwin') return written(await prepareMac(files, told));
  if (files.length > 0 || told.github !== undefined)
    throw new Error('files and --github are for macOS. Run it on a Mac');
  if (process.platform === 'win32') return written(await prepareWindows());
  return 'On Linux there is nothing to sign: a .deb that is downloaded installs without it';
}

/** All steps, and only for the first that is not done what is to do. */
export function written(steps: readonly Step[]): string {
  const next = steps.find(({ done }) => !done);
  return steps
    .flatMap((step) => [
      `${step.done ? '✓' : '○'} ${step.what}`,
      ...(step === next || step.done ? (step.how ?? []).map((line) => `    ${line}`) : []),
    ])
    .join('\n');
}
