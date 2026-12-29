import { pause, write, type Handle } from './file';
import { outcome } from './outcome';

type Said = Record<string, unknown>;
/** The one that all three systems have. */
const VIDEO = 'video/mp4';
const AUDIO = 'audio/mp4';
const LONG = 3000;

/** Shows it, and gives its size and whether there is more in it than one colour. */
async function look(from: MediaStream | Blob): Promise<Said> {
  const video = document.createElement('video');
  video.muted = true;
  if (from instanceof Blob) video.src = URL.createObjectURL(from);
  else video.srcObject = from;
  document.body.append(video);
  await video.play();
  await pause(1000);
  const { videoWidth: width, videoHeight: height } = video;
  const canvas = document.createElement('canvas');
  Object.assign(canvas, { width, height });
  const context = canvas.getContext('2d');
  context?.drawImage(video, 0, 0);
  const { data = [] } = context?.getImageData(0, 0, width, height) ?? {};
  const colours = new Set(new Uint32Array(Uint8ClampedArray.from(data).buffer));
  video.remove();
  return { isWide: width > 100 && height > 100, isPicture: colours.size > 1 };
}
/** Whether there is a sound in it. What was recorded is played, and not only decoded: WebKitGTK 2.52 may write an end that is broken. */
async function hear(from: MediaStream | Blob): Promise<boolean> {
  const context = new AudioContext();
  await context.resume();
  const analyser = context.createAnalyser();
  if (from instanceof Blob) {
    const audio = new Audio(URL.createObjectURL(from));
    audio.loop = true;
    context.createMediaElementSource(audio).connect(analyser).connect(context.destination);
    await audio.play();
  } else context.createMediaStreamSource(from).connect(analyser);
  const samples = new Float32Array(analyser.fftSize);
  // The microphone of a test may be silent between its tones
  const heard = await Array.from({ length: 50 }).reduce<Promise<boolean>>(async (before) => {
    if (await before) return true;
    await pause(100);
    analyser.getFloatTimeDomainData(samples);
    return samples.some((one) => Math.abs(one) > 0.01);
  }, Promise.resolve(false));
  await context.close();
  return heard;
}

async function record(stream: MediaStream, mimeType: string): Promise<Blob> {
  const recorder = new MediaRecorder(stream, { mimeType });
  const parts: Blob[] = [];
  const { promise, resolve, reject } = Promise.withResolvers<unknown>();
  recorder.addEventListener('dataavailable', ({ data }) => {
    parts.push(data);
  });
  recorder.addEventListener('stop', resolve);
  recorder.addEventListener('error', reject);
  recorder.start();
  await pause(LONG);
  recorder.stop();
  await promise;
  return new Blob(parts, { type: recorder.mimeType });
}
const stop = (stream: MediaStream): void => stream.getTracks().forEach((track) => track.stop());

/** Takes a picture and a sound, records them and saves them, when ../media.ts is ready for it. */
export async function tryMedia(handle: Handle): Promise<void> {
  const done: Said = {};
  const step = async (name: string, task: () => Promise<unknown>): Promise<void> => {
    await write(handle, JSON.stringify({ ...done, next: name }));
    done[name] = await outcome(task);
  };
  const take = async (wanted: MediaStreamConstraints): Promise<MediaStream> =>
    navigator.mediaDevices.getUserMedia(wanted);
  let film: Blob | undefined;
  // It stays until the end: the camera of a Linux test is there only once
  let first: MediaStream | undefined;
  await step('both', async () => {
    first = await take({ video: true, audio: true });
    const live = { ...(await look(first)), isLoud: await hear(first) };
    film = await record(first, VIDEO);
    return { live, recorded: { ...(await look(film)), isLoud: await hear(film) } };
  });
  await step('camera', async () => {
    const stream = await take({ video: true });
    return stream.getTracks().map(({ kind }) => kind);
  });
  await step('microphone', async () => {
    const stream = await take({ audio: true });
    const sound = await record(stream, AUDIO);
    stop(stream);
    return { isLoud: await hear(sound) };
  });
  const { promise, resolve } = Promise.withResolvers<unknown>();
  const failed: unknown[] = [];
  const share = async (): Promise<void> => {
    // It has to be asked for in the moment that the key is pressed
    const asked = navigator.mediaDevices.getDisplayMedia({ video: true });
    const task = async (): Promise<unknown> => {
      const stream = await asked;
      const [track] = stream.getVideoTracks();
      const isGiven = track?.readyState === 'live';
      // The one of Linux takes the picture only out of the memory of a graphics card
      const isSeen = !navigator.userAgent.includes('Linux');
      const seen = isSeen ? await look(stream) : undefined;
      const recorded = isSeen ? await look(await record(stream, VIDEO)) : undefined;
      stop(stream);
      return { isGiven, ...(isSeen ? { seen, recorded } : {}) };
    };
    const what = await outcome(task);
    // WebKitGTK 2.52 gives the desktop 10 ms for each answer, and a busy computer is later. ../media.ts presses the key again
    if (what !== 'OverconstrainedError' || failed.push(what) === 3) resolve(what);
  };
  const onKey = (): void => {
    void share();
  };
  addEventListener('keydown', onKey);
  await step('screen', async () => promise);
  removeEventListener('keydown', onKey);
  if (first !== undefined) stop(first);
  await write(
    handle,
    JSON.stringify({ ...done, size: film?.size ?? 0, type: film?.type, next: 'save' }),
  );
  if (film === undefined) return;
  // As in the guide. The window asks where to
  const link = document.createElement('a');
  link.href = URL.createObjectURL(film);
  link.download = 'film.mp4';
  link.click();
}
