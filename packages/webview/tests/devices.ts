/**
 * Looks for devices from the page of an app that says so, and then from one that does not: `mise run test:devices`. There is one on the
 * network, which is this test itself (responder.ts), and the page speaks to it.
 */
import { join } from 'node:path';

import { desktop } from './desktop';
import { found, make } from './made';
import { appear, ownAddress } from './responder';

type Said = Record<string, unknown> & { next: 'end' };
const isEnd = (what: object): what is Said => 'next' in what && what.next === 'end';

using server = Bun.serve({
  port: 0,
  hostname: '0.0.0.0',
  // A device lets the pages of others read what it says only when it says so
  fetch: () => new Response('ここだよ', { headers: { 'access-control-allow-origin': '*' } }),
});
const { port = 0 } = server;

async function saidBy(
  name: string,
  allow: readonly string[],
  more: readonly string[] = [],
  env: Readonly<Record<string, string>> = {},
): Promise<Said> {
  await using made = await make(allow, env, {}, () => more);
  const file = join(made.folder, name);
  await Bun.write(file, `http://${ownAddress()}:${String(port)}/`);
  made.open(file);
  const said = await found(file, isEnd);
  console.error(Bun.inspect(said, { depth: 9 }));
  return said;
}
const problems: unknown[] = [];
const expect = (said: Said, expected: Record<string, unknown>): void => {
  Object.entries(expected).forEach(([name, value]) => {
    if (!Bun.deepEquals(said[name], value))
      problems.push({ name, expected: value, said: said[name] });
  });
};

const device = await appear({
  name: '居間.1',
  service: '_okeru-test._tcp',
  host: 'okeru-test-device',
  port,
  details: ['model=テスト', 'path=/a=b', 'Color'],
});

const said = await saidBy(
  'devices.txt',
  ['network=To try it', 'usb'],
  ['--service', '_okeru-test._tcp'],
);
// A Mac shows an app nothing until the person has allowed it, and there is nobody here. What finds it is tried in macos.rs
const isNotAllowed =
  process.platform === 'darwin' && [0, 'NotAllowedError'].some((one) => one === said['network']);
if (isNotAllowed) console.error('okeru-webview: nobody has allowed the app to look on the network');
else
  expect(said, {
    device: {
      name: '居間.1',
      host: 'okeru-test-device.local',
      address: ownAddress(),
      port,
      details: { model: 'テスト', path: '/a=b', Color: '' },
    },
  });
expect(said, {
  other: 'NotAllowedError',
  wrong: 'TypeError',
  answer: 'ここだよ',
});
// What is plugged in differs, and a computer in a data center may have nothing
if (!Array.isArray(said['usb'])) problems.push({ usb: said['usb'] });
expect(await saidBy('no-devices.txt', []), {
  bluetooth: 'NotAllowedError',
  network: 'NotAllowedError',
  usb: 'NotAllowedError',
});

// BlueZ is where the programs of the system are, and no other computer here has it. The one of the test says what it has
const bluez = process.platform === 'linux' ? await desktop('bluez.py') : undefined;
const { bluetooth } = await saidBy(
  'bluetooth.txt',
  ['bluetooth=To try it'],
  [],
  bluez && { DBUS_SYSTEM_BUS_ADDRESS: bluez.address },
);
await bluez?.end();
if (bluez !== undefined)
  expect(
    { bluetooth, next: 'end' },
    {
      bluetooth: [
        { name: 'マウス', connected: false },
        { name: '居間のスピーカー', connected: true },
      ],
    },
  );
// A Mac asks the person, and there is nobody here
else if (!Array.isArray(bluetooth) && process.platform !== 'darwin') problems.push({ bluetooth });

device[Symbol.dispose]();
if (problems.length === 0)
  console.error('okeru-webview: the page finds what the app looks for, and nothing else');
else {
  console.error(Bun.inspect(problems, { depth: 9 }));
  process.exitCode = 1;
}
