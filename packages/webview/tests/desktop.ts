/** A Linux without a desktop has nobody to show notifications or the tray. One of the programs in Python here does it. */
import { join } from 'node:path';

export type Desktop = {
  readonly address: string;
  /** What the person does with it, in the words of that program. */
  readonly tell: (what: string) => void;
  /** Gives all that it wrote. */
  readonly end: () => Promise<string>;
};
export async function desktop(program: string): Promise<Desktop> {
  const bus = Bun.spawn(['dbus-daemon', '--session', '--nofork', '--print-address'], {
    stdio: ['ignore', 'pipe', 'ignore'],
  });
  const { value } = await bus.stdout.getReader().read();
  const address = new TextDecoder().decode(value).trim();
  const python = process.env['PYTHON'] ?? '/usr/bin/python3';
  const shows = Bun.spawn([python, join(import.meta.dir, program)], {
    env: { ...process.env, DBUS_SESSION_BUS_ADDRESS: address },
    stdio: ['pipe', 'pipe', 'inherit'],
  });
  return {
    address,
    tell(what) {
      void shows.stdin.write(`${what}\n`);
      void shows.stdin.flush();
    },
    async end() {
      shows.kill();
      bus.kill();
      return new Response(shows.stdout).text();
    },
  };
}
