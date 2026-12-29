/**
 * Checks data part by part. What is wrong is left out and told, as a browser leaves it out without a word, and the rest
 * stays as it was written, in its order, also what okeru does not know.
 */
import type { GenericSchema } from 'valibot';

import { Table } from './others';
import { checked, read } from './read';
import { placeOf } from './reason';

type Place = readonly (string | number)[];
type Notes = string[];
/** The value in a list of its own, or an empty list for what is left out. */
export type Part = (value: unknown, place: Place, notes: Notes) => unknown[];

function leftOut(place: Place, why: string, notes: Notes): [] {
  notes.push(`\`${placeOf(place)}\` in the manifest is left out: ${why}`);
  return [];
}

export const one =
  (model: GenericSchema): Part =>
  (value, place, notes) => {
    const found = checked(model, value);
    return 'wrong' in found ? leftOut(place, found.wrong, notes) : [value];
  };

export const listOf =
  (part: Part): Part =>
  (value, place, notes) =>
    Array.isArray(value)
      ? [value.flatMap((item: unknown, at) => part(item, [...place, at], notes))]
      : leftOut(place, 'it has to be a list', notes);

/** An object, which is left out when it lacks one of `needs`. */
export const withParts =
  (parts: Readonly<Record<string, Part>>, needs: readonly string[] = []): Part =>
  (value, place, notes) => {
    const all = read(Table, value);
    if (all === undefined) return leftOut(place, 'it has to be an object', notes);
    const right = Object.entries(all).flatMap(([name, inside]) => {
      const part = Object.hasOwn(parts, name) ? parts[name] : undefined;
      const found =
        part === undefined || inside === undefined
          ? [inside]
          : part(inside, [...place, name], notes);
      return found.map((there) => [name, there] as const);
    });
    const lacking = needs.find((name) => right.every(([there]) => there !== name));
    return lacking === undefined
      ? [Object.fromEntries(right)]
      : leftOut(place, `it has no \`${lacking}\``, notes);
  };
