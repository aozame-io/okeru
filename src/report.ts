import type { Finished } from './finish';

/** Says in the output of the build what finish() did. */
export function report({ files, bytes, warnings }: Finished): void {
  for (const line of warnings) console.warn(`okeru: ${line}`);
  console.warn(
    `okeru: ${String(files)} files (${(bytes / 1024).toFixed(0)} KB) are kept for use without a network`,
  );
}
