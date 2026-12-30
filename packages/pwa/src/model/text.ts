/**
 * Text and numbers from outside. Each kind has a name (a brand), so that the path of a file cannot be passed where its
 * address is wanted, and limits, so that nothing of any length gets in. The rules are in docs/DATA.md.
 */
import {
  brand,
  check,
  maxLength,
  maxValue,
  metadata,
  minLength,
  minValue,
  number,
  pipe,
  string,
} from 'valibot';

type Limits = { min: number; max: number };

export const text = <const Name extends string>(name: Name, { min, max }: Limits) =>
  pipe(string(), minLength(min), maxLength(max), brand(name));

/** A number within limits, both included. NaN and the infinities are always refused. */
export const amount = <const Name extends string>(
  name: Name,
  { min, max, whole }: Limits & { whole: boolean },
) =>
  pipe(
    number(),
    minValue(min),
    maxValue(max),
    check((value) => !whole || Number.isInteger(value), 'it has to be a whole number'),
    // No check can be read, and the editor is told of this one
    metadata({ whole }),
    brand(name),
  );
