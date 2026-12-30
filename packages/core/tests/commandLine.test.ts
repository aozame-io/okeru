import { expect, test } from 'bun:test';

import { argumentsIn } from '../src/commandLine';

const options = {
  out: { type: 'string' },
  for: { type: 'string' },
  id: { type: 'string' },
} as const;

test.each([
  ['--ot', 'there is no option --ot. Did you mean --out? --help lists all'],
  // 設定の名前のほうを書いた
  ['--outdir', 'there is no option --outdir. Did you mean --out? --help lists all'],
  ['--devices', 'there is no option --devices. Did you mean --for? --help lists all'],
  ['--port', 'there is no option --port. --help lists all'],
])('無い設定 %s は、正しい名前を言う', (written, said) => {
  expect(() => argumentsIn({ args: [written], options })).toThrow(said);
});
