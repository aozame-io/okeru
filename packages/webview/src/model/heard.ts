/** What the page of an app under test (`../test/driver.ts`) says to the test. Any script in that page could say it, too. */
import type { IncomingMessage } from 'node:http';
import { buffer } from 'node:stream/consumers';

import {
  array,
  boolean,
  type GenericSchema,
  type InferOutput,
  object,
  optional,
  pipe,
  unknown,
  uuid,
} from 'valibot';

import { checked, jsonIn } from '../../../core/src/model/read';
import { amount, text } from '../../../core/src/model/text';

const ID = { min: 36, max: 36 };
/** The same one as long as the window is open. */
const WindowId = pipe(text('WindowId', ID), uuid());
export type WindowId = InferOutput<typeof WindowId>;
/** Another one each time that the page is loaded. */
const LoadId = pipe(text('LoadId', ID), uuid());
export type LoadId = InferOutput<typeof LoadId>;
const CommandNumber = amount('CommandNumber', { min: 1, max: 2 ** 53 - 1, whole: true });

/** It has nothing to do, and asks. */
export const Next = object({ id: WindowId, load: LoadId });
export type Next = InferOutput<typeof Next>;
/** It has found what it was to click. */
export const Acts = object({ number: CommandNumber });
/** `value` is what the function of the test gave, and may be anything. */
export const Done = object({
  number: CommandNumber,
  value: optional(unknown()),
  error: optional(text('Failure', { min: 0, max: 10_000_000 })),
});
/** It asks the person for files or a folder. */
export const Choose = object({ several: boolean() });

/** What the dialogs of the page have said. */
export const Said = array(text('Said', { min: 0, max: 10_000_000 }));

/** Throws for what the page of this version does not say. */
export function heard<const S extends GenericSchema>(model: S, value: unknown): InferOutput<S> {
  const found = checked(model, value);
  if ('wrong' in found) throw new Error(`the page said what it never says: ${found.wrong}`);
  return found.value;
}
export async function heardIn<const S extends GenericSchema>(
  model: S,
  request: IncomingMessage,
): Promise<InferOutput<S>> {
  const bytes = await buffer(request);
  return heard(model, jsonIn(bytes.toString('utf8')));
}
