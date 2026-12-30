/** What the page asks for its own window and for the others, by `messages.json`. */
import { afterAll, beforeAll, expect, test } from 'bun:test';

import type { Given } from '../src/page/given';
import { asks, beginAsking, endAsking, realFetch, wanted } from './asking';
import messages from './messages.json';

/** That of `openWindow()`, and not of `open()`. */
const isSending = (body: unknown): boolean =>
  typeof body === 'object' && body !== null && 'files' in body;

beforeAll(beginAsking);
afterAll(endAsking);

test('the page asks for the size and the place of its window as it is written', async () => {
  const { okeru } = await import('../src/page/system');
  const { opening, sized } = await import('../src/page/bounds');
  expect(
    await asks(async () => {
      // The answer here is one of a file
      await okeru.getWindowBounds().catch(() => undefined);
      await okeru.setWindowState('maximized');
      await okeru.setWindowState('minimized');
      await okeru.setWindowState('fullscreen');
      await okeru.setWindowState('normal');
      const open = opening(() => null);
      open('notes.html', '', 'popup,Width=400,height=300, screenY=20,left=x');
      open('notes.html', '_self', 'width=400');
      open('https://example.com', '', 'width=400');
      sized.resizeTo(640, 480.5);
      sized.moveTo(-20, 40);
    }),
  ).toEqual(wanted('state', 'open', 'resize', 'move').filter(({ body }) => !isSending(body)));
});

test('on Windows the page asks for what opens elsewhere, and leaves the rest to the web view', async () => {
  const { openingElsewhere } = await import('../src/page/another');
  const left: unknown[] = [];
  const open = openingElsewhere((url) => {
    left.push(url);
    return null;
  });
  expect(
    await asks(async () => {
      open('notes.html', '', 'left=5,width=400');
      open('https://example.com/', '_blank');
      open('notes.html', '_self');
      open('notes.html', 'inner');
      open('mailto:a@example.com');
      open('');
    }),
  ).toEqual(wanted('visit'));
  expect(left).toEqual(['notes.html', 'notes.html', 'mailto:a@example.com', '']);
});

test('the page asks for other windows as it is written', async () => {
  const { GivenFile } = await import('../src/page/files');
  const { windows } = await import('../src/page/windows');
  const file = new GivenFile(messages.given as Given);
  const place = { left: 500, top: 300.5, width: 400, height: 300 };
  const answers: Record<string, unknown> = {
    open: messages.listed.id,
    windows: [messages.listed],
    dropped: [5, 6],
  };
  const arrived = `${JSON.stringify(messages.arrived)}\n{"okeru:file":0}`;
  const arrivals = [arrived, arrived, 'null'];
  const { fetch: before, reportError: report } = globalThis;
  globalThis.fetch = Object.assign(
    async (path: string | URL | Request, asking?: RequestInit) => {
      const answer = await before(path, asking);
      const name = (typeof path === 'string' ? path : '').replace('app://localhost/~okeru/', '');
      if (name === 'take') return new Response(arrivals.shift());
      return name in answers ? Response.json(answers[name]) : answer;
    },
    { preconnect: realFetch.preconnect },
  );
  globalThis.reportError = () => undefined;
  try {
    const got: unknown[] = [];
    const drag = { dataTransfer: { dropEffect: 'none' } } as DragEvent;
    const questions = await asks(async () => {
      await windows.openWindow('tab.html', { ...place, data: { text: 'メモ', file } });
      windows.onWindowsChanged(() => undefined)();
      windows.onWindowsChanged(() => undefined)();
      await windows.openWindow('/');
      expect(await windows.appWindows()).toEqual([messages.listed]);
      await windows.sendToWindow(messages.listed.id, undefined);
      expect(await windows.droppedAt(drag)).toEqual({ left: 5, top: 6 });
      const { promise, resolve } = Promise.withResolvers<undefined>();
      windows.onSent((data) => {
        got.push(data);
        if (got.length < 2) return;
        setTimeout(resolve, 10, undefined);
        throw new Error('no room');
      });
      await promise;
    });
    expect(got).toEqual([file, file]);
    const known = wanted(
      'open',
      'windows',
      'hearwindows',
      'send',
      'dropped',
      'take',
      'took',
    ).filter(({ name, body }) => name !== 'open' || isSending(body));
    known.forEach((question) => expect(questions).toContainEqual(question));
    questions.forEach((question) => expect(known).toContainEqual(question));
  } finally {
    globalThis.fetch = before;
    globalThis.reportError = report;
  }
});

test('what is sent while the window says that there is nothing is not left there', async () => {
  const { okeruSent, windows } = await import('../src/page/windows');
  const { fetch: before } = globalThis;
  const waiting: string[] = [];
  let isLate = true;
  globalThis.fetch = Object.assign(
    async (path: string | URL | Request, asking?: RequestInit) => {
      if (typeof path !== 'string' || !path.endsWith('/take')) return before(path, asking);
      const answer = waiting.shift() ?? 'null';
      if (answer === 'null' && isLate) {
        isLate = false;
        waiting.push(`${JSON.stringify({ number: 4, files: [] })}\n"late"`);
        okeruSent();
      }
      return new Response(answer);
    },
    { preconnect: realFetch.preconnect },
  );
  try {
    const { promise, resolve } = Promise.withResolvers<unknown>();
    windows.onSent(resolve);
    expect(await Promise.race([promise, Bun.sleep(1000)])).toBe('late');
    // It asks once more whether there is another one
    await Bun.sleep(10);
  } finally {
    globalThis.fetch = before;
  }
});

test('the page asks for a mark on the icon as it is written', async () => {
  const { okeru } = await import('../src/page/system');
  const { badge } = await import('../src/page/badge');
  expect(
    await asks(async () => {
      await badge.setAppBadge(5);
      await badge.clearAppBadge();
      await okeru.setProgress(0.4);
    }),
  ).toEqual(wanted('badge', 'progress'));
  await expect(badge.setAppBadge(-1)).rejects.toThrow(TypeError);
  await expect(okeru.setProgress(Number.NaN)).rejects.toThrow(TypeError);
});
