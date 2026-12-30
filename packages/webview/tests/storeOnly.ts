import { fromStore } from './store';

await fromStore((what, isRight) => {
  console.error(`${isRight ? 'yes' : 'NO'}: ${what}`);
  if (!isRight) process.exitCode = 1;
});
