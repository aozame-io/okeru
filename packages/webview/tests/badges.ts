import { badgeProblems } from './badge';

const run = async (left: number): Promise<void> => {
  if (left === 0) return;
  const began = Date.now();
  const said = await badgeProblems().catch((error: unknown) => [String(error)]);
  console.error(`BADGE ${left} ${Date.now() - began} ${JSON.stringify(said)}`);
  await run(left - 1);
};
await run(20);
