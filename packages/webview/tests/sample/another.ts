import type { Handle } from './file';

const pause = (long: number): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, long);
  });
/** The ways of a page to another window. The page there closes it at once. */
const WAYS = {
  open: () => void window.open('./index.html#child'),
  link: (): void => {
    const link = Object.assign(document.createElement('a'), {
      href: './index.html#child',
      target: '_blank',
    });
    document.body.append(link);
    link.click();
    link.remove();
  },
  loose: (): void => {
    Object.assign(document.createElement('a'), {
      href: './index.html#child',
      target: '_blank',
    }).click();
  },
  form: (): void => {
    const form = Object.assign(document.createElement('form'), {
      action: './index.html#child',
      target: '_blank',
    });
    document.body.append(form);
    form.submit();
    form.remove();
  },
};
/** How much of what the page wants while another window opens does not come. */
async function lostWhile(open: () => void, want: () => Promise<unknown>): Promise<number> {
  const all = Array.from({ length: 30 }, async (_, at) => {
    await pause(at * 2);
    if (at === 5) open();
    return want();
  });
  const ended = await Promise.allSettled(all);
  // Until the other one is gone
  await pause(1500);
  return ended.filter(({ status }) => status === 'rejected').length;
}
async function ownPage(): Promise<void> {
  const answer = await fetch('./index.html', { cache: 'no-store' });
  const text = await answer.text();
  if (!text.includes('<script')) throw new Error('it is another one');
}

/** Each way to another window, and how much was lost. */
export const lostWhileOpening = async (handle: Handle): Promise<number[]> => [
  await lostWhile(WAYS.open, ownPage),
  await lostWhile(WAYS.link, ownPage),
  await lostWhile(WAYS.loose, ownPage),
  await lostWhile(WAYS.form, () => handle.getFile()),
];
