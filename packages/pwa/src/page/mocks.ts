/**
 * Mock Service Worker (MSW) answers the requests of a page with a worker of its own. A folder has one worker, so okeru's
 * would take the place of that one, and the page would get no more answers from it.
 */
import { tableOf } from '../../../core/src/shape';
import { MOCKS, SAID, WAIT } from '../shared/mocks';

export const isMocks = (worker: ServiceWorker | null | undefined): boolean =>
  MOCKS.test(worker?.scriptURL ?? '');

/**
 * Whether MSW answers this page. Its worker may also be one that a page left behind, which nothing would ever take away.
 * So it is only believed once the page and the worker talk, which they do every 5 seconds.
 */
export async function isMocked(worker: string): Promise<boolean> {
  const { serviceWorker } = navigator;
  // When the page before this one ends, its MSW takes the registration away, and still answers here
  const { controller } = serviceWorker;
  const found = await serviceWorker.getRegistration(worker);
  if (![controller, found?.active, found?.waiting, found?.installing].some(isMocks)) return false;
  return new Promise((resolve) => {
    const end = (mocked: boolean): void => {
      clearTimeout(timer);
      serviceWorker.removeEventListener('message', hear);
      resolve(mocked);
    };
    const hear = ({ data }: MessageEvent<unknown>): void => {
      const { type } = tableOf(data);
      if (typeof type === 'string' && SAID.includes(type)) end(true);
    };
    const timer = setTimeout(end, WAIT, false);
    serviceWorker.addEventListener('message', hear);
  });
}
