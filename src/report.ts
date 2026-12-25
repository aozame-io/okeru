import type { Finished } from './finish';

/** Says in the output of the build what finish() did. */
export function report({ files, bytes, offline, warnings }: Finished): void {
  // oxlint-disable-next-line no-restricted-syntax -- could be a forEach. It stays so that the published files do not change
  for (const line of warnings) console.warn(`okeru: ${line}`);
  console.warn(
    `okeru: ${String(files)} files (${(bytes / 1024).toFixed(0)} KB) are kept for use without a network`,
  );
  console.warn(
    offline === undefined
      ? 'okeru: add an offline.html to show it there for addresses that are not kept'
      : `okeru: ${offline} is shown there for addresses that are not kept`,
  );
}
