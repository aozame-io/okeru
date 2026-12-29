import { join } from 'node:path';

import { found, make } from './made';

const isEnd = (what: object): what is object => 'next' in what && what.next === 'end';
const run = async (how: string): Promise<void> => {
  await using made = await make();
  const file = join(made.folder, 'lost.txt');
  await Bun.write(file, how);
  made.open(file);
  console.error(
    `LOST ${process.env['OKERU_WAY'] ?? 'as it is'}`,
    JSON.stringify(await found(file, isEnd)),
  );
};
const ways = (process.env['OKERU_HOW'] ?? 'form').split(' ');
await ways.reduce(async (before, how) => {
  await before;
  await run(how);
}, Promise.resolve());
