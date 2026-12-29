/** Where the page may fetch from. `host/src/fetch/addresses.rs` reads the same file, so that both agree on what a rule is. */
import { expect, test } from 'bun:test';

import { parse, safeParse } from 'valibot';

import { FetchRule, FetchRules } from '../src/model/names';
import addresses from './addresses.json';

test('a rule is read as the window reads it', () => {
  addresses.right.forEach((rule) => expect<string>(parse(FetchRule, rule)).toBe(rule));
  expect(addresses.wrong.filter((rule) => safeParse(FetchRule, rule).success)).toEqual([]);
});

test('names in other scripts are written as servers know them', () => {
  const rules = ['https://例え.jp', 'https://*.例え.jp:8443', 'http://例え.jp:*'];
  expect<string[]>(parse(FetchRules, rules)).toEqual([
    'https://xn--r8jz45g.jp',
    'https://*.xn--r8jz45g.jp:8443',
    'http://xn--r8jz45g.jp:*',
  ]);
});

test('all servers without encryption are only there together with those at home', () => {
  const isRight = (...rules: string[]): boolean => safeParse(FetchRules, rules).success;
  expect(isRight('http://*')).toBe(false);
  expect(isRight('https://*', 'http://*:8080')).toBe(false);
  expect(isRight('http://*', 'local')).toBe(true);
  expect(isRight('http://*.example.com')).toBe(true);
});
