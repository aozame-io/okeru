/** Where data from outside gets in: a model goes in with it, and what comes out has the type of the model. */
import { safeParse, type BaseIssue, type GenericSchema, type InferOutput } from 'valibot';

import { reasonOf } from './reason';

export type Checked<Value> = { value: Value } | { wrong: string };

/** The value, or what is wrong with it, for the person who wrote it. */
export function checked<const S extends GenericSchema>(
  model: S,
  value: unknown,
): Checked<InferOutput<S>> {
  const { success, output, issues } = safeParse(model, value);
  return success
    ? { value: output }
    : { wrong: issues.map((issue: BaseIssue<unknown>) => reasonOf(issue)).join('; ') };
}

/** `undefined` when it does not fit. */
export function read<const S extends GenericSchema>(
  model: S,
  value: unknown,
): InferOutput<S> | undefined {
  const found = checked(model, value);
  return 'value' in found ? found.value : undefined;
}

/** Throws for text that is not JSON. Some editors put a mark in front that JSON does not allow. */
export const jsonIn = (text: string): unknown => JSON.parse(text.replace(/^\uFEFF/u, ''));

/** `undefined` also for text that is not JSON. */
export function readJson<const S extends GenericSchema>(
  model: S,
  text: string,
): InferOutput<S> | undefined {
  try {
    return read(model, jsonIn(text));
  } catch {
    return undefined;
  }
}
