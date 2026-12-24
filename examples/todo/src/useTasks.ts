import { useEffect, useState } from 'react';

export type Task = { id: string; title: string; done: boolean };

const KEY = 'okeru-todo:tasks';

/** アイコンの右上の数。ブラウザの機能 1 行で済むので、okeru には無い。使えない所では何もしない */
function showOnIcon(count: number): void {
  if ('setAppBadge' in navigator) void navigator.setAppBadge(count).catch(() => undefined);
}

/** この端末の中だけに置く、やることの一覧 */
export function useTasks() {
  const [tasks, setTasks] = useState(() => JSON.parse(localStorage.getItem(KEY) ?? '[]') as Task[]);
  useEffect(() => {
    localStorage.setItem(KEY, JSON.stringify(tasks));
    // 0 にすると、印は消える
    showOnIcon(tasks.filter(({ done }) => !done).length);
  }, [tasks]);
  return [tasks, setTasks] as const;
}
