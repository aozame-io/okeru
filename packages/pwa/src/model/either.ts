/** Of two forms, the one the value was meant to be, so that what is wrong is said about that one. */
import { type GenericSchema, lazy } from 'valibot';

export const either = <const One extends GenericSchema, const Whole extends GenericSchema>(
  one: One,
  whole: Whole,
) =>
  Object.assign(
    lazy((value): One | Whole => (typeof value === 'object' && value !== null ? whole : one)),
    { forms: [one, whole] as const },
  );
