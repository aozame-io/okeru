import { expect, test } from 'bun:test';

import mise from '../mise.toml';
import rust from '../rust-toolchain.toml' with { type: 'text' };

test('mise のタスクが使う Rust は、rust-toolchain.toml と同じ版', () => {
  const version = /^channel = "(?<version>[^"]+)"/mu.exec(rust)?.groups?.['version'];
  expect(version).toBeDefined();
  expect(mise).toHaveProperty('vars.rust', version);
});
