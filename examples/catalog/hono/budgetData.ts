import { todayIn } from '@najimu/ui/hono';

import type { Data } from '../../budget/src/data';

/** 「今月の一覧」に出るように、今日の分にする */
const day = todayIn(undefined);

export const some: Data = {
  budget: 50_000,
  entries: [
    { id: '1', day, kind: '食べもの', yen: 1280 },
    { id: '2', day, kind: '交通', yen: 420 },
    { id: '3', day, kind: '遊び', yen: 3600 },
  ],
};
export const none: Data = { budget: 50_000, entries: [] };
const spent = (yen: number): Data => ({
  budget: 50_000,
  entries: [{ id: '1', day, kind: '食べもの', yen }],
});
/** 残りが 2 割を切ると、色が変わる */
export const little = spent(43_000);
export const over = spent(56_400);
