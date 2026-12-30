/**
 * What the module `@okeru/helper` is made of, which `okeru-webview` writes for a helper in Rust (`../helperTypes.ts`). Nobody else is to
 * use this.
 */
import type { CallOptions } from '../page/link';
import { own } from './own';

export type { CallOptions } from '../page/link';

/** A function of the helper. */
export function call(
  name: string,
  values: readonly unknown[],
  options?: CallOptions,
): Promise<unknown> {
  const window = own();
  const { helper } = window ?? {};
  if (helper !== undefined) return helper.call(name, values, options);
  const why =
    window === undefined ? 'a browser has no helper' : 'this app was made without this helper';
  return Promise.reject(new DOMException(why, 'NotSupportedError'));
}
/** What the page does when the helper calls this function. Gives what ends it. `hearsAll`: it only tells something. */
export const on = (
  name: string,
  handler: (...values: unknown[]) => unknown,
  hearsAll = false,
): (() => void) =>
  own()?.helper?.onList(name, (values) => handler(...values), hearsAll) ?? (() => undefined);
