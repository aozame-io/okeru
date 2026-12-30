/** An iPhone of one's own: how it is found, and how it gets to the Vite of the computer. The way through the real tools is in dev.ts. */
import { expect, test } from 'bun:test';
import { createServer } from 'node:http';
import { type AddressInfo, connect } from 'node:net';
import type { NetworkInterfaceInfo } from 'node:os';

import { missingOn, phoneNamed, phonesIn } from '../src/apple';
import { addressIn, openGate } from '../src/gate';

const phone = (name: string, more: object = {}, hardware: object = {}): object => ({
  identifier: `id of ${name}`,
  hardwareProperties: { udid: `udid of ${name}`, deviceType: 'iPhone', ...hardware },
  deviceProperties: { name, developerModeStatus: 'enabled' },
  connectionProperties: { pairingState: 'paired', tunnelState: 'disconnected' },
  ...more,
});
const listOf = (...devices: readonly unknown[]): string =>
  JSON.stringify({ info: { jsonVersion: 2 }, result: { devices } });

test('the phones are those that devicectl lists, of the kind that was asked for', () => {
  const listed = listOf(
    phone('Mine'),
    phone('Tablet', {}, { deviceType: 'iPad' }),
    phone('Watch', {}, { deviceType: 'appleWatch' }),
    phone('Made up', {}, { reality: 'simulated' }),
    { identifier: 'strange' },
    phone('Old', { connectionProperties: undefined }),
  );
  const names = (kind: 'iphone' | 'ipad'): string[] =>
    phonesIn(listed, kind).map((one) => String(one.deviceProperties.name));
  expect(names('iphone')).toEqual(['Mine', 'Old']);
  expect(names('ipad')).toEqual(['Tablet']);
  expect(phonesIn('no JSON', 'iphone')).toEqual([]);
});

test('a phone is found by its name, however it is typed, and by its numbers', () => {
  const phones = phonesIn(listOf(phone('Dana’s iPhone'), phone('花のiPhone')), 'iphone');
  const nameOf = (name: string): unknown => phoneNamed(phones, name)?.deviceProperties.name;
  expect(nameOf("dana's iphone")).toBe('Dana’s iPhone');
  expect(nameOf('花のiPhone')).toBe('花のiPhone');
  expect(nameOf('udid of 花のiPhone')).toBe('花のiPhone');
  expect(nameOf('id of 花のiPhone')).toBe('花のiPhone');
  expect(nameOf('Dana')).toBeUndefined();
});

test('what is to be done on the phone is said', () => {
  const missing = (more: object): string | undefined => {
    const [one] = phonesIn(listOf(phone('Mine', more)), 'iphone');
    if (one === undefined) throw new Error('it was left out');
    return missingOn(one);
  };
  expect(missing({})).toBeUndefined();
  expect(missing({ connectionProperties: undefined })).toBeUndefined();
  expect(missing({ connectionProperties: { pairingState: 'unpaired' } })).toContain('tap Trust');
  expect(missing({ connectionProperties: { tunnelState: 'unavailable' } })).toContain('cable');
  expect(missing({ deviceProperties: { name: 'Mine', developerModeStatus: 'disabled' } })).toBe(
    'Mine takes no apps from Xcode yet. Turn on Developer Mode there, in Settings > Privacy & Security',
  );
});

test('the address is the one in the Wi-Fi', () => {
  const one = (address: string, more: object = {}): NetworkInterfaceInfo =>
    ({ address, family: 'IPv4', internal: false, ...more }) as NetworkInterfaceInfo;
  const all = {
    lo0: [one('127.0.0.1', { internal: true })],
    utun3: [one('10.8.0.2')],
    en5: [one('169.254.3.4')],
    en10: [one('192.168.1.10')],
    en0: [one('fe80::1', { family: 'IPv6' }), one('192.168.1.5')],
  };
  expect(addressIn(all)).toBe('192.168.1.5');
  expect(addressIn({ lo0: all.lo0, utun3: all.utun3, en5: all.en5 })).toBeUndefined();
});

/** All that comes back for the bytes that were sent. */
async function answerTo(port: number, sent: string, until: string): Promise<string> {
  const socket = connect({ host: '127.0.0.1', port });
  const { promise, resolve, reject } = Promise.withResolvers<string>();
  let all = '';
  socket.once('error', reject).once('close', () => {
    resolve(all);
  });
  socket.on('data', (part: Buffer) => {
    all += part.toString();
    if (all.includes(until)) socket.destroy();
  });
  socket.write(sent);
  return promise;
}

test('only who knows the secret gets to the server', async () => {
  const asked: string[] = [];
  const server = createServer((request, response) => {
    asked.push(`${String(request.method)} ${String(request.url)}`);
    response.writeHead(201, { 'x-of': 'server' });
    request.pipe(response);
  });
  server.on('upgrade', (request, socket, first: Buffer) => {
    asked.push(`upgrade ${String(request.url)}`);
    socket.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: a\r\nConnection: Upgrade\r\n\r\n');
    socket.write(first);
    socket.pipe(socket);
  });
  const { promise, resolve } = Promise.withResolvers<unknown>();
  server.listen(0, '127.0.0.1', () => {
    resolve(undefined);
  });
  await promise;
  const { port } = server.address() as AddressInfo;
  const gate = await openGate('127.0.0.1', port);
  const place = `http://127.0.0.1:${String(gate.port)}`;
  try {
    const upgrade = (path: string): string =>
      `GET ${path} HTTP/1.1\r\nHost: a\r\nUpgrade: a\r\nConnection: Upgrade\r\n\r\n`;
    const paths = ['/', '/main.ts', `/${gate.secret}`, `/x/${gate.secret}/`, `/?${gate.secret}/`];
    const refused = await Promise.all(paths.map((path) => fetch(place + path)));
    expect(refused.map(({ status }) => status)).toEqual(paths.map(() => 403));
    expect(await answerTo(gate.port, upgrade('/'), '\r\n\r\n')).toStartWith('HTTP/1.1 403');
    expect(asked).toEqual([]);

    const answer = await fetch(`${place}/${gate.secret}/a%20b?c=d`, { method: 'POST', body: 'e' });
    expect([answer.status, answer.headers.get('x-of'), await answer.text()]).toEqual([
      201,
      'server',
      'e',
    ]);
    const open = `/${gate.secret}/?token=1`;
    expect(await answerTo(gate.port, `${upgrade(open)}more`, 'more')).toEndWith('more');
    expect(asked).toEqual(['POST /a%20b?c=d', `upgrade ${open}`]);
  } finally {
    gate.close();
    server.closeAllConnections();
    server.close();
  }
  expect(await fetch(place).catch(() => 'closed')).toBe('closed');
});
