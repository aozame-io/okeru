/** Writes a tar, with what a package for Debian needs of it: everything belongs to root, and names may be long. */
export type Entry = {
  /** With slashes, and one at the end of a folder. */
  readonly name: string;
  readonly bytes?: Uint8Array;
  readonly runs?: boolean;
};

const BLOCK = 512;
const NAME = 100;
const filled = (bytes: Uint8Array): Uint8Array =>
  Buffer.concat([bytes, new Uint8Array((BLOCK - (bytes.length % BLOCK)) % BLOCK)]);

function head(name: Uint8Array, kind: string, mode: number, size: number, seconds: number): Buffer {
  const block = Buffer.alloc(BLOCK);
  const octal = (value: number, at: number, length: number): void => {
    block.write(value.toString(8).padStart(length - 1, '0'), at, 'latin1');
  };
  block.set(name.subarray(0, NAME));
  octal(mode, 100, 8);
  octal(0, 108, 8);
  octal(0, 116, 8);
  octal(size, 124, 12);
  octal(seconds, 136, 12);
  // The sum is made with spaces where it goes itself
  block.write('        ', 148, 'latin1');
  block.write(kind, 156, 'latin1');
  block.write('ustar  \0', 257, 'latin1');
  block.write('root', 265, 'latin1');
  block.write('root', 297, 'latin1');
  octal(
    block.reduce((sum, byte) => sum + byte, 0),
    148,
    7,
  );
  return block;
}

export function tarOf(entries: readonly Entry[], seconds: number): Uint8Array {
  const parts = entries.flatMap(({ name, bytes = new Uint8Array(), runs = false }) => {
    const said = Buffer.from(name);
    const isFolder = name.endsWith('/');
    const kind = isFolder ? '5' : '0';
    const own = head(said, kind, isFolder || runs ? 0o755 : 0o644, bytes.length, seconds);
    // The way of GNU for a name that is too long, which dpkg reads: an entry before it that has only the name
    const long = Buffer.concat([said, new Uint8Array(1)]);
    const before =
      said.length < NAME
        ? []
        : [head(Buffer.from('././@LongLink'), 'L', 0o644, long.length, 0), filled(long)];
    return [...before, own, filled(bytes)];
  });
  return Buffer.concat([...parts, new Uint8Array(BLOCK * 2)]);
}
