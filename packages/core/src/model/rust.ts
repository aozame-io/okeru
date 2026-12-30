/** What the tools of Rust say of what they have made. */
import { array, type InferOutput, literal, nullable, object, optional, pipe, regex } from 'valibot';

import { DiskPath } from './names';
import { text } from './text';

/** The folders of the crates in Rust that are for the page. */
export const Wasm = array(DiskPath);

/** A line of `cargo build --message-format=json` for each crate, also for one that was built before. */
export const Made = object({
  reason: literal('compiler-artifact'),
  /** Such as `path+file:///home/me/app/search#0.1.0`. */
  package_id: text('CrateId', { min: 1, max: 10_000 }),
  manifest_path: DiskPath,
  executable: optional(nullable(DiskPath)),
  filenames: array(DiskPath),
  target: object({
    name: text('CrateName', { min: 1, max: 1000 }),
    kind: array(text('CrateKind', { min: 1, max: 100 })),
  }),
});
export type Made = InferOutput<typeof Made>;

/** At the end of the id of a crate. */
export const CrateVersion = pipe(
  text('CrateVersion', { min: 5, max: 100 }),
  regex(/^\d+\.\d+\.\d+(?:[-+][\w.+-]+)?$/u),
);
export type CrateVersion = InferOutput<typeof CrateVersion>;
