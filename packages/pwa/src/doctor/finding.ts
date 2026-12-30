/** What the doctor says, and how it reads the service worker of a build. */
import { createHash } from 'node:crypto';

import type { FileHash } from '../../../core/src/model/names';
import { readJson } from '../../../core/src/model/read';
import { cleanupSource } from '../build/cleanup';
import { WrittenBuild } from '../build/model/buildFile';
import { pushWorkerSource } from '../build/workerSource';

export type Finding = {
  /** A mistake stops something from working. A warning may be meant that way. */
  kind: 'mistake' | 'warning';
  what: string;
  /** What to do about it. */
  fix: string;
};

export const mistake = (what: string, fix: string): Finding => ({ kind: 'mistake', what, fix });
export const warning = (what: string, fix: string): Finding => ({ kind: 'warning', what, fix });

/** The first few names, and how many more there are. */
export function some(names: readonly string[]): string {
  const more = names.length - 3;
  return names.slice(0, 3).join(', ') + (more > 0 ? ` and ${String(more)} more` : '');
}

export const files = (count: number): string => (count === 1 ? '1 file' : `${String(count)} files`);

/** Whether these bytes are what the build wrote, told as the worker does. */
export const isOf = (bytes: Uint8Array, hash: FileHash): boolean =>
  createHash('sha256').update(bytes).digest('hex').startsWith(hash);

/** The build in a worker of okeru, 'cleanup' for the one of `okeru clean`, or undefined for one of somebody else. */
export function buildIn(source: string): WrittenBuild | 'cleanup' | undefined {
  if (source === cleanupSource || source.endsWith(pushWorkerSource)) return 'cleanup';
  // Code of the app's own may stand in front of it, and may have a BUILD too
  const lines = Array.from(source.matchAll(/^const BUILD = (.+);$/gmu), ([, text = '']) => text);
  return lines.map((text) => readJson(WrittenBuild, text)).find((build) => build !== undefined);
}
