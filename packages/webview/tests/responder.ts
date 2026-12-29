/** A device that says on the network that it is there, for a computer that has none beside it: as much of mDNS (RFC 6762) as that takes. */
import { createSocket } from 'node:dgram';
import { networkInterfaces } from 'node:os';

const GROUP = '224.0.0.251';
const PORT = 5353;
/** The kinds of records, and how long they are good for. */
const [A, PTR, TXT, SRV] = [1, 12, 16, 33];
const SECONDS = 120;

const part = (text: string): Buffer => {
  const bytes = Buffer.from(text);
  return Buffer.concat([Buffer.from([bytes.length]), bytes]);
};
/** A name is made of parts, and a dot in one of them is only a letter. */
const nameOf = (parts: readonly string[]): Buffer =>
  Buffer.concat([...parts.map(part), Buffer.from([0])]);
const numbers = (...all: number[]): Buffer => {
  const bytes = Buffer.alloc(all.length * 2);
  all.forEach((number, at) => {
    bytes.writeUInt16BE(number, at * 2);
  });
  return bytes;
};
/** `isOwn`: nobody else has a record of this name, so that it takes the place of older ones. */
function record(name: readonly string[], kind: number, data: Buffer, isOwn = true): Buffer {
  const head = numbers(kind, isOwn ? 0x80_01 : 1, 0, SECONDS, data.length);
  return Buffer.concat([nameOf(name), head, data]);
}

/** The address of this computer on its network. */
export function ownAddress(): string {
  const all = Object.values(networkInterfaces()).flatMap((some) => some ?? []);
  const found = all.find(({ family, internal }) => family === 'IPv4' && !internal);
  if (found === undefined) throw new Error('this computer is on no network');
  return found.address;
}

type Told = { name: string; service: string; host: string; port: number; details: string[] };
/** Says it again and again, and to whoever asks. */
export async function appear({ name, service, host, port, details }: Told): Promise<Disposable> {
  const address = ownAddress();
  // On the Macs of GitHub, what this says does not reach the part of the system that listens. The system itself says it there
  if (process.platform === 'darwin') {
    const args = [name, service, 'local', String(port), `${host}.local`, address, ...details];
    const says = Bun.spawn(['dns-sd', '-P', ...args], { stdio: ['ignore', 'ignore', 'inherit'] });
    return { [Symbol.dispose]: () => says.kill() };
  }
  const kind = [...service.split('.'), 'local'];
  const own = [name, ...kind];
  const at = [host, 'local'];
  const records = [
    record(kind, PTR, nameOf(own), false),
    record(own, SRV, Buffer.concat([numbers(0, 0, port), nameOf(at)])),
    record(own, TXT, Buffer.concat(details.map(part))),
    record(at, A, Buffer.from(address.split('.').map(Number))),
  ];
  const message = Buffer.concat([numbers(0, 0x84_00, 0, records.length, 0, 0), ...records]);
  // The system listens at the same place
  const socket = createSocket({
    type: 'udp4',
    reuseAddr: true,
    reusePort: process.platform !== 'win32',
  });
  const say = (): void => {
    socket.send(message, PORT, GROUP);
  };
  const { promise, resolve, reject } = Promise.withResolvers<undefined>();
  socket.once('error', reject);
  socket.bind(PORT, () => resolve(undefined));
  await promise;
  socket.addMembership(GROUP, address);
  socket.setMulticastInterface(address);
  socket.setMulticastLoopback(true);
  socket.setMulticastTTL(255);
  // A question for this kind has its name in it. An answer has another mark at its beginning
  const asked = nameOf(kind);
  const askedOfOwn = nameOf(own);
  const askedOfHost = nameOf(at);
  socket.on('message', (bytes) => {
    const isQuestion = bytes.length > 12 && bytes.readUInt16BE(2) < 0x80_00;
    if (isQuestion && [asked, askedOfOwn, askedOfHost].some((one) => bytes.includes(one))) say();
  });
  say();
  const timer = setInterval(say, 1000);
  return {
    [Symbol.dispose]() {
      clearInterval(timer);
      socket.close();
    },
  };
}
