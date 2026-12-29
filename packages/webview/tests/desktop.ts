/** A Linux without a desktop has nobody to show notifications or the tray. One of the programs in Python here does it. */
import { join } from 'node:path';

export type Desktop = {
  readonly address: string;
  /** What the person does with it, in the words of that program. */
  readonly tell: (what: string) => void;
  /** Waits until it has written this. */
  readonly says: (what: string) => Promise<void>;
  /** Gives all that it wrote. */
  readonly end: () => Promise<string>;
};
export async function desktop(program: string, ...args: readonly string[]): Promise<Desktop> {
  const bus = Bun.spawn(['dbus-daemon', '--session', '--nofork', '--print-address'], {
    stdio: ['ignore', 'pipe', 'ignore'],
  });
  const { value } = await bus.stdout.getReader().read();
  const address = new TextDecoder().decode(value).trim();
  const python = process.env['PYTHON'] ?? '/usr/bin/python3';
  const shows = Bun.spawn([python, join(import.meta.dir, program), ...args], {
    env: { ...process.env, DBUS_SESSION_BUS_ADDRESS: address },
    stdio: ['pipe', 'pipe', 'inherit'],
  });
  let said = '';
  const heard = (async () => {
    const reader = new TextDecoder();
    // oxlint-disable-next-line no-restricted-syntax -- 書かれた順に、終わるまで読む
    for await (const part of shows.stdout) said += reader.decode(part, { stream: true });
  })();
  return {
    address,
    async says(what) {
      // oxlint-disable-next-line no-restricted-syntax -- いつ書かれるか分からない
      while (!said.split('\n').includes(what)) {
        if (shows.exitCode !== null) throw new Error(`${program} has ended: ${said}`);
        // oxlint-disable-next-line no-await-in-loop -- 同上
        await Bun.sleep(100);
      }
    },
    tell(what) {
      void shows.stdin.write(`${what}\n`);
      void shows.stdin.flush();
    },
    async end() {
      // It ends by itself when nobody can write to it any more, and takes what it began with it
      if (args.length > 0) await shows.stdin.end();
      else shows.kill();
      await heard;
      bus.kill();
      return said;
    },
  };
}
