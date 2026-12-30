import { tableOf } from '../../../core/src/shape';

/**
 * MSW in the page only listens to the worker it began with. Once a newer build has replaced that worker, it would leave
 * every request without an answer. The new one packs its messages up (worker/beside.ts), and here they come out as if nobody
 * in particular had sent them, which MSW takes.
 */
export function relay(): void {
  const { serviceWorker } = navigator;
  serviceWorker.addEventListener('message', ({ data: packed, ports }: MessageEvent<unknown>) => {
    const { okeruMocks: data } = tableOf(packed);
    if (data === undefined) return;
    serviceWorker.dispatchEvent(new MessageEvent('message', { data, ports: [...ports] }));
  });
}
