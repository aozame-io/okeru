/** Only to find out why an app ends when one of its windows is closed. */
import { join } from 'node:path';

import { programIn } from '../src/index';
import { make } from './made';

await using made = await make();
const { folder } = made;
await Bun.write(
  join(folder, 'many/index.html'),
  `<!doctype html><title>Many</title><style>div{position:absolute;width:60px;height:60px;background:#48c;will-change:transform}</style><body><script>
  const all = Array.from({ length: 30 }, () => document.body.appendChild(document.createElement('div')));
  const draw = (time) => {
    all.forEach((one, at) => { one.style.transform = 'translate(' + (at * 15 + Math.sin(time / 90 + at) * 40) + 'px,' + at * 10 + 'px)'; one.textContent = String(Math.round(time)); });
    requestAnimationFrame(draw);
  };
  if (location.search === '?child') { requestAnimationFrame(draw); setTimeout(() => window.close(), 50 + Math.random() * 1200); }
  else {
    let left = 250;
    const timer = setInterval(() => {
      if (left === 0) { clearInterval(timer); setTimeout(() => window.close(), 5000); return; }
      left -= 1;
      window.open('/index.html?child', '_blank');
    }, 350);
  }
  </script>`,
);
await Bun.write(
  join(folder, 'many/manifest.webmanifest'),
  JSON.stringify({ name: 'Many', icons: [{ src: 'icon.png', sizes: '512x512' }] }),
);
await Bun.write(join(folder, 'many/icon.png'), Bun.file(join(import.meta.dir, 'sample/icon.png')));
const program = programIn(
  await made.cli('many', '--id', 'io.example.many', '--out', 'native-many'),
);
const began = Date.now();
const app = Bun.spawn([program], { stdio: ['ignore', 'inherit', 'inherit'] });
const timer = setTimeout(() => app.kill(), 170_000);
await app.exited;
clearTimeout(timer);
console.error(
  `RESULT lingers ${String(process.env['LINGERS'])}: code ${String(app.exitCode)} signal ${String(app.signalCode)} after ${String(Date.now() - began)} ms`,
);
