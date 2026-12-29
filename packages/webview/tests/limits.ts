/** What `appFetch()` may not reach, however it is asked: a part of `fetch.ts`. */
import type { appFetch as AppFetch } from '../src/page/fetch';
import type { Page } from '../src/test';
import { friend, stranger, selfSigned } from './servers';

declare const okeruWindow: { appFetch: typeof AppFetch };

export async function limits(
  page: Page,
  same: (what: string, is: unknown, wanted: unknown) => void,
): Promise<void> {
  const port = String(friend.port);
  const at = `http://127.0.0.1:${port}`;
  const other = `http://127.0.0.1:${String(stranger.port)}`;
  same(
    'it follows as a browser does, and nowhere else',
    await page.evaluate(
      async (url: string, elsewhere: string) => {
        const { appFetch } = okeruWindow;
        const leads = (to: string, status = 302): string =>
          `${url}/leads?${String(new URLSearchParams({ to, status: String(status) }))}`;
        const failure = async (task: Promise<unknown>): Promise<string> => {
          try {
            await task;
            return 'nothing failed';
          } catch (error) {
            return error instanceof Error ? error.name : String(error);
          }
        };
        const post = async (status: number): Promise<unknown> => {
          const answer = await appFetch(leads('/told', status), { method: 'POST', body: 'milk' });
          const { method, body, type } = (await answer.json()) as Record<string, unknown>;
          return [answer.redirected, answer.url === `${url}/told`, method, body, type];
        };
        const manual = await appFetch(leads('/told'), { redirect: 'manual' });
        return [
          await post(302),
          await post(307),
          [manual.status, manual.headers.get('location')],
          await failure(appFetch(leads('/told'), { redirect: 'error' })),
          await failure(appFetch(`${url}/leads`)),
          await failure(appFetch(leads(elsewhere))),
          await failure(appFetch(leads('file:///etc/passwd'))),
        ];
      },
      at,
      other,
    ),
    [
      [true, true, 'GET', '', null],
      [true, true, 'POST', 'milk', 'text/plain;charset=UTF-8'],
      [302, '/told'],
      'TypeError',
      'TypeError',
      'NotAllowedError',
      'TypeError',
    ],
  );
  same(
    'it reaches nothing that the app has not named',
    await page.evaluate(
      (addresses: readonly string[]) =>
        Promise.all(
          addresses.map(async (address) => {
            try {
              await okeruWindow.appFetch(address);
              return 'reached';
            } catch (error) {
              return error instanceof Error ? error.name : String(error);
            }
          }),
        ),
      [
        other,
        `http://localhost:${port}`,
        `https://127.0.0.1:${port}`,
        'https://a.localhost',
        'https://10.0.0.1',
      ],
    ),
    Array.from({ length: 5 }, () => 'NotAllowedError'),
  );
  same(
    'an error says what was wrong',
    await page.evaluate(async (address: string) => {
      try {
        await okeruWindow.appFetch(address);
        return '';
      } catch (error) {
        return error instanceof Error ? error.message : '';
      }
    }, other),
    `the app may not fetch from ${other}. Whoever makes it can add that to \`fetch\` in okeru.config.ts`,
  );
  using badge = await selfSigned();
  if (badge !== undefined)
    same(
      'a server that cannot say who it is gets nothing',
      await page.evaluate(
        (url: string) =>
          okeruWindow.appFetch(url, { method: 'POST', body: 'a secret' }).then(
            () => 'reached',
            (error: unknown) => (error instanceof Error ? error.name : String(error)),
          ),
        `https://localhost:${String(badge.port)}`,
      ),
      'TypeError',
    );
  same(
    'a frame of another site gets nothing',
    await page.evaluate(async (url: string) => {
      const { promise, resolve } = Promise.withResolvers<unknown>();
      addEventListener('message', ({ data }) => resolve(data), { once: true });
      const frame = document.createElement('iframe');
      frame.sandbox.add('allow-scripts');
      const question = JSON.stringify(
        JSON.stringify({ load: '', url, method: 'GET', headers: [], body: 'nothing' }),
      );
      frame.srcdoc = `<script type="module">
        const asked = fetch('${location.origin}/~okeru/fetch', { method: 'POST', body: ${question} });
        const said = await asked.then((answer) => answer.text(), () => 'refused');
        parent.postMessage([said, 'okeruWindow' in window], '*');
      </script>`;
      document.body.append(frame);
      return promise;
    }, `${at}/told`),
    ['refused', false],
  );
}
