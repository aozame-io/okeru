import { isMocks } from './mocks';

/** The worker of MSW answers only when okeru was built into it, which it is not on a development server. */
const PATIENCE = 3000;

/** Says something to a service worker, and brings its answer. */
export function ask(worker: ServiceWorker | null | undefined, message: unknown): Promise<unknown> {
  return new Promise((resolve) => {
    if (worker === null || worker === undefined) {
      resolve(undefined);
      return;
    }
    const { port1, port2 } = new MessageChannel();
    port1.addEventListener('message', ({ data }) => {
      resolve(data);
    });
    port1.start();
    if (isMocks(worker)) setTimeout(resolve, PATIENCE, undefined);
    worker.postMessage(message, [port2]);
  });
}
