/** Texts that whoever makes the app writes for one language or for many. */
import {
  check,
  type GenericSchema,
  type InferInput,
  type InferOutput,
  lazy,
  literal,
  pipe,
  record,
  transform,
} from 'valibot';

import { bestOf } from '../languages';
import { Language, Reason } from './app';
import { either } from './either';

/** Written out, since the types of the declarations are made of it. `forms`: for the JSON Schema. */
type OneOrMany<One extends GenericSchema<string, string>> = GenericSchema<
  InferInput<One> | Readonly<Record<string, InferInput<One>>>,
  InferOutput<One> | Record<Language, InferOutput<One>>
> & { readonly forms: readonly [GenericSchema, GenericSchema] };
/** One text, or one for each language. English, or else the first one, is for all who speak none of them. */
export const localized = <const One extends GenericSchema<string, string>>(
  one: One,
): OneOrMany<One> =>
  either(
    one,
    pipe(
      record(Language, one),
      check((all) => Object.keys(all).length > 0, "it needs a text, such as { en: 'Notes' }"),
    ),
  );

const Reasons = localized(Reason);
const None = pipe(
  literal(true),
  transform(() => ''),
  Reason,
);
type AnyReason = GenericSchema<
  InferInput<typeof None> | InferInput<typeof Reasons>,
  InferOutput<typeof Reasons>
>;
/** Why the app uses something. `true` is for what nobody is asked about, and is the same as an empty text. */
export const WhyUsed = Object.assign(
  lazy((value): AnyReason => (value === true ? None : Reasons)),
  { forms: [None, Reasons] as const },
);

type Written<Text extends string> = Text | Readonly<Record<string, Text>>;
/** For whoever speaks none of the languages. Not only the first one: a tool may put the keys into another order. */
export function usualOf<const Text extends string>(text: Written<Text>): Text {
  if (typeof text === 'string') return text;
  const [first] = Object.values(text);
  const usual = text[bestOf(Object.keys(text), 'en') ?? ''] ?? first;
  if (usual === undefined) throw new Error('a text has no language');
  return usual;
}
export const languagesOf = (...texts: readonly Written<string>[]): string[] => [
  ...new Set(texts.flatMap((text) => (typeof text === 'string' ? [] : Object.keys(text)))),
];
/** For somebody who speaks `language`. */
export function inLanguage<const Text extends string>(text: Written<Text>, language: string): Text {
  if (typeof text === 'string') return text;
  return text[bestOf(Object.keys(text), language) ?? ''] ?? usualOf(text);
}
