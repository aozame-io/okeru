import { expect, test } from 'bun:test';

import { outcome } from '../e2e/sample/outcome';
import { getUserMediaOfLinux } from '../src/page/media';

type Asked = Parameters<MediaDevices['getUserMedia']>[0];
const devices = (...kinds: MediaDeviceKind[]): MediaDevices => {
  const has: Pick<MediaDevices, 'enumerateDevices'> = {
    enumerateDevices: async () =>
      kinds.map((kind) => ({ kind, deviceId: '', groupId: '', label: '', toJSON: () => ({}) })),
  };
  return Object.assign(Object.create(null) as MediaDevices, has);
};
const refuses = (name: string): MediaDevices['getUserMedia'] =>
  getUserMediaOfLinux(async () => {
    throw new DOMException('no', name);
  });

test('a microphone is asked for with a rate, and what the page asked for stays', async () => {
  const asked: Asked[] = [];
  const ask = getUserMediaOfLinux(async (wanted) => {
    asked.push(wanted);
    return Object.create(null) as MediaStream;
  });
  await ask.call(devices(), { audio: true, video: true });
  await ask.call(devices(), { audio: { sampleRate: 16_000, echoCancellation: true } });
  await ask.call(devices(), { video: true });
  expect(asked).toEqual([
    { audio: { sampleRate: 48_000 }, video: true },
    { audio: { sampleRate: 16_000, echoCancellation: true } },
    { video: true },
  ]);
});

test('a computer without the device says so, as in the other systems', async () => {
  const ask = refuses('OverconstrainedError');
  const nameOf = async (has: MediaDevices, wanted: Asked): Promise<unknown> =>
    outcome(async () => ask.call(has, wanted));
  expect(await nameOf(devices(), { audio: true })).toBe('NotFoundError');
  expect(await nameOf(devices('audioinput'), { audio: true, video: true })).toBe('NotFoundError');
  // The device is there, but not as the page wants it
  expect(await nameOf(devices('videoinput'), { video: { width: { exact: 9 } } })).toBe(
    'OverconstrainedError',
  );
});

test('a refusal stays a refusal', async () => {
  const said = await outcome(async () =>
    refuses('NotAllowedError').call(devices(), { audio: true }),
  );
  expect(said).toBe('NotAllowedError');
});
