/**
 * What the code in the browser reads from outside: caches, messages and headers. An older or a newer version of okeru may have written
 * it, or any script of the page. Valibot would make the worker half as large again, so this looks by hand (docs/DATA.md). Of the brands
 * only the types are used, which leave nothing in the code.
 */
import type { Brand } from 'valibot';

export type { Brand } from 'valibot';

export type Table = Readonly<Record<string, unknown>>;

/** The page of one window, or a worker of it, as the browser calls it. Empty where there is none. */
export type ClientId = string & Brand<'ClientId'>;
/** A time in milliseconds, as of Date.now(). */
export type Moment = number & Brand<'Moment'>;
export const isMoment = (value: unknown): value is Moment => Number.isFinite(value);

// oxlint-disable-next-line typescript/no-unsafe-type-assertion -- it is a number, and a time by what it is
export const now = (): Moment => Date.now() as Moment;

export const isText = (value: unknown): value is string => typeof value === 'string';
export const isTexts = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every(isText);
/** With nothing in it for what is no object, so that each part is looked at just the same. */
export const tableOf = (value: unknown): Table =>
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- every object can be read like this
  typeof value === 'object' && value !== null ? (value as Table) : {};
/** The table in a text of JSON. */
export function tableIn(text: string | null | undefined): Table {
  try {
    return tableOf(JSON.parse(text ?? ''));
  } catch {
    return {};
  }
}
/** What is in an answer that okeru has kept as JSON. */
export const jsonIn = (answer: Response): Promise<unknown> => answer.json();
/** Whatever a text of JSON has in it. It throws when it has none. */
export const valueIn = (
  text: string,
  each?: (this: unknown, key: string, value: unknown) => unknown,
): unknown => JSON.parse(text, each);
