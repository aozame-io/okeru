/** 組み立てのときに動くプログラムに渡すもの */
import { afterEach, expect, test } from 'bun:test';

import { usualEnv } from '../src/rust/cargo';

const NAMES = [
  'OKERU_APPLE_KEY',
  'OKERU_WINDOWS_CERTIFICATE_PASSWORD',
  'OKERU_UPDATE_KEY',
  'OKERU_UPDATE_KEY_PASSWORD',
  'OKERU_PUSH_KEY',
];
afterEach(() => {
  NAMES.forEach((name) => {
    Reflect.deleteProperty(process.env, name);
  });
});

test('依存のコードも動くので、署名と通知の鍵は渡さない', () => {
  NAMES.forEach((name) => {
    process.env[name] = 'secret';
  });
  const env = usualEnv();
  expect(NAMES.filter((name) => name in env)).toEqual([]);
  expect(env['PATH']).toBe(process.env['PATH']);
});
