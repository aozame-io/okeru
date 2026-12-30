/** Plays the videos and sounds of an app in its real window, written as for any browser: `mise run test:window -- playing`. */
import { join } from 'node:path';

import type { open as Open } from '../src/test';
import { make } from './with/made';

const RATE = 48_000;
const LONG = 30;
/** A tone of so many seconds. With 30, it is larger than what the page reads at once. */
function tone(seconds: number): Uint8Array<ArrayBuffer> {
  const HEAD = 44;
  const size = seconds * RATE * 2;
  const data = new DataView(new ArrayBuffer(HEAD + size));
  const words = (at: number, text: string): void => {
    new TextEncoder().encodeInto(text, new Uint8Array(data.buffer, at));
  };
  words(0, 'RIFF');
  data.setUint32(4, HEAD - 8 + size, true);
  words(8, 'WAVEfmt ');
  data.setUint32(16, 16, true);
  data.setUint16(20, 1, true);
  data.setUint16(22, 1, true);
  data.setUint32(24, RATE, true);
  data.setUint32(28, RATE * 2, true);
  data.setUint16(32, 2, true);
  data.setUint16(34, 16, true);
  words(36, 'data');
  data.setUint32(40, size, true);
  new Int16Array(data.buffer, HEAD).forEach((_, at, all) => {
    all[at] = Math.round(3000 * Math.sin((at * 2 * Math.PI * 440) / RATE));
  });
  return new Uint8Array(data.buffer);
}

await using made = await make();
const { folder, cli } = made;
const page = join(folder, 'plays');
await Promise.all([
  Bun.write(
    join(page, 'index.html'),
    `<!doctype html><title>Plays</title>
<script>
  const heard = [];
  addEventListener('error', ({ target }) => heard.push(target.id), true);
</script>
<video id="film" src="film.webm" muted autoplay loop></video>
<audio id="several"><source src="none.wav"><source src="short.wav"></audio>
<audio id="missing" src="none.wav"></audio>
<audio id="broken" src="broken.wav"></audio>`,
  ),
  Bun.write(join(page, 'manifest.json'), '{ "name": "Plays" }'),
  Bun.write(join(page, 'film.webm'), Bun.file(join(import.meta.dir, 'sample/film.webm'))),
  Bun.write(join(page, 'short.wav'), tone(1)),
  Bun.write(join(page, 'long.wav'), tone(LONG)),
  Bun.write(join(page, 'broken.wav'), 'this is no sound'),
]);
await Promise.all([
  Bun.write(
    join(folder, 'closed/index.html'),
    `<!doctype html><meta http-equiv="content-security-policy" content="default-src 'self' 'unsafe-eval'"><title>Closed</title>`,
  ),
  Bun.write(join(folder, 'closed/manifest.json'), '{ "name": "Closed" }'),
  Bun.write(join(folder, 'closed/short.wav'), tone(1)),
]);
const closed = await cli('closed', '--id=io.example.closed', '--out=closed-app');
const app = await cli('plays', '--id=io.example.plays', '--out=plays-app');
const { open } = (await import(join(folder, 'node_modules/@okeru/webview/dist/test.js'))) as {
  open: typeof Open;
};

const problems: unknown[] = [];
const same = (what: string, is: unknown, wanted: unknown): void => {
  const isRight = Bun.deepEquals(is, wanted);
  console.error(`okeru-webview: ${isRight ? 'yes' : 'NO'}: ${what}`);
  if (!isRight) problems.push({ what, is, wanted });
};
declare const heard: string[];

type Shown = Awaited<ReturnType<Awaited<ReturnType<typeof Open>>['window']>>;
const withHelp = async (shown: Shown): Promise<unknown> =>
  shown.evaluate(() => {
    const until = async (isIt: () => boolean, tries = 100): Promise<boolean> => {
      if (isIt()) return true;
      if (tries === 0) return false;
      await new Promise((resolve) => {
        setTimeout(resolve, 100);
      });
      return until(isIt, tries - 1);
    };
    const played = async (media: HTMLMediaElement): Promise<string> => {
      try {
        await media.play();
        return (await until(() => media.currentTime > 0)) ? 'played' : 'stands still';
      } catch (error) {
        return error instanceof Error ? error.name : String(error);
      }
    };
    Object.assign(globalThis, { until, played });
  });
await using opened = await open({ app });
const shown = await opened.window();
await withHelp(shown);
declare const until: (isIt: () => boolean) => Promise<boolean>;
declare const played: (media: HTMLMediaElement) => Promise<string>;

same(
  'a video in the page begins by itself, and can be drawn',
  await shown.evaluate(async () => {
    const film = document.querySelector<HTMLVideoElement>('#film');
    if (film === null) return 'no film';
    const plays = await until(() => film.currentTime > 0);
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d');
    context?.drawImage(film, 0, 0);
    const colorsOf = (): boolean | string => {
      try {
        return new Set(context?.getImageData(0, 0, 64, 48).data).size > 3;
      } catch (error) {
        return error instanceof Error ? error.name : String(error);
      }
    };
    return [
      plays,
      [film.videoWidth, film.videoHeight, Math.round(film.duration)],
      colorsOf(),
      film.getAttribute('src'),
      film.currentSrc === new URL('film.webm', location.href).href,
      film.srcObject,
      film.error,
    ];
  }),
  [
    true,
    [64, 48, 3],
    // The web view of a Mac takes an address with `app:` for another site here
    process.platform === 'darwin' ? 'SecurityError' : true,
    'film.webm',
    true,
    null,
    null,
  ],
);
same(
  'with several, it takes the first that is there',
  await shown.evaluate(async () => {
    const several = document.querySelector<HTMLAudioElement>('#several');
    if (several === null) return 'no sound';
    await until(() => several.duration > 0);
    return [several.duration, several.currentSrc.endsWith('/short.wav'), await played(several)];
  }),
  [1, true, 'played'],
);
same(
  'what is missing or broken is an error, and nothing else is',
  await shown.evaluate(async () => {
    const both = ['missing', 'broken'];
    await until(() => both.every((id) => heard.includes(id)));
    const media = both.map((id) => document.querySelector<HTMLAudioElement>(`#${id}`));
    const said = await Promise.all(
      media.map(async (one) => (one === null ? '' : [one.error?.code, await played(one)])),
    );
    const others = heard.filter((id) => id !== '');
    return [others.toSorted(), said];
  }),
  [
    ['broken', 'missing'],
    [
      [4, 'NotSupportedError'],
      [4, 'NotSupportedError'],
    ],
  ],
);
same(
  'a long sound outside of the page plays, also from the middle',
  await shown.evaluate(async () => {
    const audio = new Audio('/long.wav');
    let errors = 0;
    audio.addEventListener('error', () => {
      errors += 1;
    });
    const said = await played(audio);
    audio.currentTime = 20;
    await until(() => !audio.seeking && audio.currentTime > 20);
    const at = Math.floor(audio.currentTime);
    audio.pause();
    return [said, audio.duration, at, audio.paused, errors];
  }),
  ['played', LONG, 20, true, 0],
);
same(
  'nothing is read before it is played, when the page wants it so',
  await shown.evaluate(async () => {
    const audio = document.createElement('audio');
    audio.preload = 'none';
    audio.src = '/long.wav';
    const isRead = await Promise.race([
      until(() => audio.duration > 0),
      new Promise((resolve) => {
        setTimeout(resolve, 1000, false);
      }),
    ]);
    return [isRead, await played(audio)];
  }),
  [false, 'played'],
);
same(
  'an element can go on with another file',
  await shown.evaluate(async () => {
    const audio = document.createElement('audio');
    const next = async (change: () => void, seconds: number): Promise<unknown> => {
      change();
      const said = await played(audio);
      return [said, await until(() => audio.duration === seconds)];
    };
    const all = [
      await next(() => {
        audio.src = '/short.wav';
      }, 1),
      await next(() => {
        audio.setAttribute('src', '/long.wav');
      }, 30),
      await next(() => {
        audio.src = '/long.wav';
        audio.src = '/short.wav';
      }, 1),
      await next(() => {
        audio.load();
      }, 1),
    ];
    audio.removeAttribute('src');
    audio.load();
    const isEmpty = await until(() => audio.networkState === HTMLMediaElement.NETWORK_EMPTY);
    return [...all, isEmpty];
  }),
  [...Array.from({ length: 4 }, () => ['played', true]), true],
);
same(
  'it does not play when it was stopped before it could begin',
  await shown.evaluate(async () => {
    const audio = new Audio('/long.wav');
    const said = audio.play().then(
      () => 'played',
      (error: unknown) => (error instanceof Error ? 'refused' : String(error)),
    );
    audio.pause();
    await until(() => audio.duration > 0);
    return [await said, audio.paused, audio.currentTime];
  }),
  ['refused', true, 0],
);
same(
  'also in a component that keeps its parts to itself',
  await shown.evaluate(async () => {
    const place = document.createElement('div');
    document.body.append(place);
    const root = place.attachShadow({ mode: 'open' });
    root.innerHTML = '<audio src="/long.wav#t=5"></audio>';
    const audio = root.querySelector('audio');
    await until(() => (audio?.duration ?? 0) > 0 && (audio?.currentTime ?? 0) > 0);
    return [audio?.duration, audio?.currentTime];
  }),
  [LONG, 5],
);
same(
  'what the page has made itself plays as well',
  await shown.evaluate(async () => {
    const answer = await fetch('/short.wav');
    const audio = new Audio('/long.wav');
    await until(() => audio.duration > 0);
    audio.src = URL.createObjectURL(await answer.blob());
    return [await played(audio), audio.duration, audio.currentSrc.startsWith('blob:')];
  }),
  ['played', 1, true],
);

{
  await using other = await open({ app: closed });
  const its = await other.window();
  await withHelp(its);
  // Elsewhere it plays. On Linux the policy keeps it back, and the page has to hear so
  same(
    'a page with a policy of its own does not wait for ever',
    await its.evaluate(async () => {
      const audio = new Audio('/short.wav');
      return Promise.race([
        played(audio),
        new Promise((resolve) => {
          setTimeout(resolve, 8000, 'waits');
        }),
      ]);
    }),
    process.platform === 'linux' ? 'NotSupportedError' : 'played',
  );
}

if (problems.length === 0) console.error('okeru-webview: the videos and sounds of the app play');
else {
  console.error(Bun.inspect(problems, { depth: 9 }));
  process.exitCode = 1;
}
