import { join } from 'node:path';

import { found, make } from './made';

const isEnd = (what: object): what is object => 'next' in what && what.next === 'end';
const run = async (how: string): Promise<void> => {
  await using made = await make();
  const file = join(made.folder, 'lost.txt');
  await Bun.write(file, how);
  made.open(file);
  console.error(
    `LOST ${process.env['OKERU_B'] ?? process.env['OKERU_D'] ?? 'as it is'}`,
    JSON.stringify(await found(file, isEnd)),
  );
};
await run('none');
await run('open');
await run('link');
await run('open');
