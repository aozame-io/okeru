/** 予定。この端末の中だけに置く */
export type Plan = { id: string; day: string; time: string; title: string };

const KEY = 'okeru-calendar:plans';

export const load = (): Plan[] => JSON.parse(localStorage.getItem(KEY) ?? '[]') as Plan[];
export const save = (plans: readonly Plan[]): void =>
  localStorage.setItem(KEY, JSON.stringify(plans));
