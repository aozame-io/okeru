/** What is wrong with a value, in words for the person who wrote it. */
import type { BaseIssue } from 'valibot';

import { didYouMean } from '../near';

/** `keep['/api/*'].days`, `needs[0]` */
export const placeOf = (keys: readonly unknown[]): string =>
  keys.reduce<string>((before, key) => {
    if (typeof key === 'number') return `${before}[${String(key)}]`;
    const name = String(key);
    if (!/^[\w$]+$/u.test(name)) return `${before}['${name}']`;
    return before === '' ? name : `${before}.${name}`;
  }, '');

const kindOf = (value: unknown): string => {
  if (value === null || value === undefined || Number.isNaN(value)) return String(value);
  if (Array.isArray(value)) return 'a list';
  if (typeof value === 'object') return 'an object';
  return typeof value === 'function' ? 'a function' : `a ${typeof value}`;
};

const KINDS: Readonly<Record<string, string>> = {
  string: 'text',
  number: 'a number',
  boolean: 'true or false',
  function: 'a function',
  array: 'a list',
  picklist: '',
};

/** The texts of `@okeru/pwa`, which are not in the settings (`packages/pwa/src/page/guide.ts`). */
const OF_PAGE = /^"(?:addTo(?:HomeScreen|Dock)|openInBrowser)/u;
const limit = (expected: string | null): string => (expected ?? '').replace(/^[<>]=/u, '');

function wrongIn({ type, expected, received, input, message }: BaseIssue<unknown>): string {
  if (type === 'check' || type === 'regex') return message;
  if (type === 'max_length')
    return `it has ${received} characters, and may have ${limit(expected)}`;
  if (type === 'min_length') return 'it is empty';
  if (type === 'max_value') return `it is ${received}, and may be ${limit(expected)} at most`;
  if (type === 'min_value') return `it is ${received}, and has to be ${limit(expected)} or more`;
  if (type === 'strict_object' && expected === 'never')
    return OF_PAGE.test(received)
      ? 'the page says this, so write it into startPwa({ texts })'
      : 'there is no such option';
  if (type === 'picklist' && typeof input === 'string') {
    const all = (expected ?? '').replaceAll(/[()"]/gu, '').split(' | ');
    return `it is '${input}', which is none of ${all.join(', ')}${didYouMean(input, all)}`;
  }
  const wanted = KINDS[type] ?? 'an object';
  return `it has to be ${wanted === '' ? 'text' : wanted}, and is ${kindOf(input)}`;
}

/** With the place in front, where the value is inside of another. */
export function reasonOf(issue: BaseIssue<unknown>): string {
  const place = placeOf((issue.path ?? []).map(({ key }) => key));
  return `${place === '' ? '' : `\`${place}\`: `}${wrongIn(issue)}`;
}
