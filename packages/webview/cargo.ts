/** `cargo metadata --format-version 1` のうち、ライセンスの一覧（notices.ts）が読む所 */
import { array, type InferOutput, nullable, object, pipe, regex } from 'valibot';

import { DiskPath } from '../core/src/model/names';
import { checked, jsonIn } from '../core/src/model/read';
import { text } from '../core/src/model/text';

/** cargo の中だけの呼び名。版や取ってきた所まで入る */
const CrateId = text('CrateId', { min: 1, max: 10_000 });
export type CrateId = InferOutput<typeof CrateId>;
/** crates.io が受け取る形。アドレスに入れる */
const CrateName = pipe(text('CrateName', { min: 1, max: 64 }), regex(/^[\w-]+$/u));
/** `MIT OR Apache-2.0` など */
const License = text('License', { min: 1, max: 1000 });

const Crate = object({
  id: CrateId,
  name: CrateName,
  version: text('CrateVersion', { min: 1, max: 256 }),
  license: nullable(License),
  authors: array(text('Author', { min: 0, max: 1000 })),
  repository: nullable(text('Repository', { min: 0, max: 10_000 })),
  manifest_path: DiskPath,
});
export type Crate = InferOutput<typeof Crate>;

const Metadata = object({
  packages: array(Crate),
  resolve: object({
    root: CrateId,
    nodes: array(
      object({
        id: CrateId,
        deps: array(
          object({
            pkg: CrateId,
            // null は、ふだんの依存。ほかは dev と build
            dep_kinds: array(object({ kind: nullable(text('DepKind', { min: 1, max: 100 })) })),
          }),
        ),
      }),
    ),
  }),
});

/** 部品を 1 つでも読み落とすと、載せるべき表示が抜けるので、合わなければ止める */
export function metadataIn(said: string): InferOutput<typeof Metadata> {
  const found = checked(Metadata, jsonIn(said));
  if ('wrong' in found) throw new Error(`cargo metadata の形が違う: ${found.wrong}`);
  return found.value;
}
