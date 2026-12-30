/** One file of a build, as finish() writes it into the service worker, and as the doctor reads it out of one. */
import { array, type InferOutput, literal, object, optional } from 'valibot';

import { FileAddress, FileHash } from '../../../../core/src/model/names';

const BuildFile = object({
  path: FileAddress,
  hash: FileHash,
  /** The addresses a page is opened by, when the file is a page. */
  asked: optional(array(FileAddress)),
  /** More than BIG. */
  big: optional(literal(true)),
  /** Not brought to everyone: it is kept once it was used. */
  later: optional(literal(true)),
});
export type BuildFile = InferOutput<typeof BuildFile>;

/** What the doctor reads. The worker may be of another version of okeru, so the rest is not looked at. */
export const WrittenBuild = object({ files: array(BuildFile) });
export type WrittenBuild = InferOutput<typeof WrittenBuild>;
