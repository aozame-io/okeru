/** 調べもの（main には入れない）: Finder と同じ開き方で、閉じているアプリをファイルとリンクで開く */
import { join } from 'node:path';

import { make } from './made';

await using made = await make([], {}, {});
const file = join(made.folder, 'cold.txt');
await Bun.write(file, '{}');
await Bun.$`open -n -a ${made.app} ${file}`;
await Bun.sleep(8000);
const said = await Bun.file(file).text();
console.error('COLD', said.slice(0, 600));
const ps = await Bun.$`ps -axo pid,ppid,command`.text();
console.error(
  ps
    .split('\n')
    .filter((line) => line.includes(made.folder))
    .join('\n'),
);
await Bun.$`pkill -f ${made.program}`.nothrow();
