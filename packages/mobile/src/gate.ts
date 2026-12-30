/**
 * The way from a phone to the Vite of this computer. A cable gives an iPhone none, so it comes over the network, where others are too. Vite
 * stays reachable from this computer only, and this lets in who knows the secret, which only the app is told.
 */
import { randomBytes } from 'node:crypto';
import { createServer, type IncomingMessage, request as ask } from 'node:http';
import { type AddressInfo, connect } from 'node:net';
import { type NetworkInterfaceInfo, networkInterfaces } from 'node:os';

/** The address of this computer that a phone in the same network finds. Those of VPNs and of cables lead elsewhere. */
export function addressIn(
  all: Readonly<Record<string, readonly NetworkInterfaceInfo[] | undefined>>,
): string | undefined {
  return Object.entries(all)
    .filter(([name]) => name.startsWith('en'))
    .toSorted(([one], [other]) => one.localeCompare(other, 'en', { numeric: true }))
    .flatMap(([, addresses]) => addresses ?? [])
    .find(
      ({ family, internal, address }) =>
        family === 'IPv4' && !internal && !address.startsWith('169.254.'),
    )?.address;
}

export function ownAddress(): string {
  const address = addressIn(networkInterfaces());
  if (address === undefined)
    throw new Error(
      'your iPhone or iPad finds this Mac over the network, and there is none. Put both into the same Wi-Fi',
    );
  return address;
}

export type Gate = {
  host: string;
  port: number;
  /** The first part of the path of all that is asked for. */
  secret: string;
  close: () => void;
};

/** `to`: the port of Vite, which need not listen yet. */
export async function openGate(host: string, to: number): Promise<Gate> {
  const secret = randomBytes(16).toString('hex');
  const inside = { host: '127.0.0.1', port: to };
  const isKnown = ({ url = '' }: IncomingMessage): boolean => url.startsWith(`/${secret}/`);
  const gate = createServer((request, response) => {
    if (!isKnown(request)) {
      response.writeHead(403).end();
      return;
    }
    const { method, headers, url = '' } = request;
    const path = url.slice(secret.length + 1);
    const asked = ask({ ...inside, method, path, headers }, (answer) => {
      response.writeHead(answer.statusCode ?? 502, answer.headers);
      // Else the first of what comes bit by bit would wait for the rest
      response.flushHeaders();
      answer.pipe(response);
    });
    asked.once('error', () => {
      if (response.headersSent) response.destroy();
      else response.writeHead(502).end();
    });
    response.once('close', () => {
      asked.destroy();
    });
    request.pipe(asked);
  });
  // How Vite tells the page of changes. It has the secret in its own path, and so gets all of it
  gate.on('upgrade', (request, socket, first: Buffer) => {
    if (!isKnown(request)) {
      socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');
      return;
    }
    const { method = 'GET', url = '', rawHeaders } = request;
    const lines = rawHeaders.flatMap((name, at) =>
      at % 2 === 0 ? [`${name}: ${rawHeaders[at + 1] ?? ''}`] : [],
    );
    const vite = connect(inside);
    vite.write([`${method} ${url} HTTP/1.1`, ...lines, '', ''].join('\r\n'));
    vite.write(first);
    vite.pipe(socket).pipe(vite);
    [vite, socket].forEach((one) => {
      one.on('error', () => {
        vite.destroy();
        socket.destroy();
      });
    });
  });
  const { promise, resolve: listens, reject } = Promise.withResolvers<unknown>();
  gate.once('error', reject).listen(0, host, () => listens(undefined));
  await promise;
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- 上で TCP で待っているので、文字列や null にはならない
  const { port } = gate.address() as AddressInfo;
  return {
    host,
    port,
    secret,
    close: () => {
      gate.close();
      gate.closeAllConnections();
    },
  };
}
