/**
 * Puts an icon, the name and the version into the window for Windows. They are in a part of the program that is called `.rsrc`, and
 * the window is built without one, so it is added at the end.
 * https://learn.microsoft.com/windows/win32/debug/pe-format
 */
type Leaf = Uint8Array;
/** Kind, then number, then what is in it. All are in English (1033), which is what is looked for last in every language. */
type Resources = ReadonlyMap<number, ReadonlyMap<number, Leaf>>;

const LANGUAGE = 1033;
const KIND = { icon: 3, icons: 14, version: 16, manifest: 24 };
/** Bytes of a table, and of a line in it. */
const TABLE = 16;
const LINE = 8;
const DATA = 16;
const SECTION = 40;

const upTo = (at: number, step: number): number => Math.ceil(at / step) * step;
const even = (bytes: Uint8Array, step = 4): Uint8Array =>
  Buffer.concat([bytes, new Uint8Array(upTo(bytes.length, step) - bytes.length)]);

function numbers(...all: readonly (readonly [bytes: 1 | 2 | 4, value: number])[]): Uint8Array {
  return Buffer.concat(
    all.map(([length, value]) => {
      const bytes = Buffer.alloc(length);
      bytes.writeUIntLE(value, 0, length);
      return bytes;
    }),
  );
}

const table = (lines: number): Uint8Array => numbers([4, 0], [4, 0], [4, 0], [2, 0], [2, lines]);

/** Three tables, one in the other (kind, number, language), then where each leaf is, then the leaves. */
function sectionOf(resources: Resources, address: number): Uint8Array {
  const kinds = [...resources].toSorted(([one], [other]) => one - other);
  const leaves = kinds.flatMap(([, byNumber]) => [...byNumber.values()]);
  const inner = 0x80_00_00_00;

  const secondAt = TABLE + LINE * kinds.length;
  const thirdAt = secondAt + TABLE * kinds.length + LINE * leaves.length;
  const dataAt = thirdAt + (TABLE + LINE) * leaves.length;
  const leavesAt = upTo(dataAt + DATA * leaves.length, 16);

  const before = kinds.map((_, at) =>
    kinds.slice(0, at).reduce((sum, [, byNumber]) => sum + byNumber.size, 0),
  );
  const first = kinds.map(([kind], at) =>
    numbers([4, kind], [4, inner + secondAt + TABLE * at + LINE * (before[at] ?? 0)]),
  );
  const second = kinds.flatMap(([, byNumber], at) => [
    table(byNumber.size),
    ...[...byNumber.keys()].map((number, index) =>
      numbers([4, number], [4, inner + thirdAt + (TABLE + LINE) * ((before[at] ?? 0) + index)]),
    ),
  ]);
  const third = leaves.flatMap((_, at) => [
    table(1),
    numbers([4, LANGUAGE], [4, dataAt + DATA * at]),
  ]);
  const padded = leaves.map((leaf) => even(leaf, 16));
  const starts = padded.map((_, at) =>
    padded.slice(0, at).reduce((sum, leaf) => sum + leaf.length, leavesAt),
  );
  const data = leaves.map((leaf, at) =>
    numbers([4, address + (starts[at] ?? 0)], [4, leaf.length], [4, 0], [4, 0]),
  );
  const tables = Buffer.concat([table(kinds.length), ...first, ...second, ...third, ...data]);
  return Buffer.concat([even(tables, 16), ...padded]);
}

/** Adds the section, and says in the head of the program where it is. */
function withResources(program: Uint8Array, resources: Resources): Uint8Array {
  const file = Buffer.from(program);
  const head = file.readUInt32LE(0x3c);
  if (file.toString('latin1', head, head + 4) !== 'PE\0\0') throw new Error('it is no program');
  const count = file.readUInt16LE(head + 6);
  const options = head + 24;
  if (file.readUInt16LE(options) !== 0x2_0b) throw new Error('it is no program for 64 bits');
  const sections = options + file.readUInt16LE(head + 20);
  const alignment = file.readUInt32LE(options + 32);
  const fileAlignment = file.readUInt32LE(options + 36);
  /** Where the head has the place of the resources, and that of a signature. */
  const place = options + 112 + 2 * 8;
  const signature = options + 112 + 4 * 8;
  const end = sections + SECTION * count;
  const isFree = file.subarray(end, end + SECTION).every((byte) => byte === 0);
  if (file.readUInt32LE(place) !== 0 || file.readUInt32LE(signature) !== 0 || !isFree)
    throw new Error('the program has resources or a signature already');

  const last = end - SECTION;
  const address = upTo(file.readUInt32LE(last + 12) + file.readUInt32LE(last + 8), alignment);
  const section = sectionOf(resources, address);
  const start = upTo(file.length, fileAlignment);
  const raw = even(section, fileAlignment);

  file.writeUInt16LE(count + 1, head + 6);
  file.writeUInt32LE(file.readUInt32LE(options + 8) + raw.length, options + 8);
  file.writeUInt32LE(upTo(address + section.length, alignment), options + 56);
  // Nobody looks at the checksum of a program, and one that is wrong is worse than none
  file.writeUInt32LE(0, options + 64);
  file.writeUInt32LE(address, place);
  file.writeUInt32LE(section.length, place + 4);
  file.write('.rsrc\0\0\0', end, 'latin1');
  const readable = 0x40_00_00_40;
  file.set(numbers([4, section.length], [4, address], [4, raw.length], [4, start]), end + 8);
  file.writeUInt32LE(readable, end + 36);
  return Buffer.concat([file, new Uint8Array(start - file.length), raw]);
}

const wide = (text: string): Uint8Array => Buffer.from(`${text}\0`, 'utf16le');
/** A part of the version: how long it is, how long its value is, whether that is text, its name, the value, and the parts in it. */
function block(
  name: string,
  value: { text?: string; bytes?: Uint8Array } = {},
  parts: readonly Uint8Array[] = [],
): Uint8Array {
  const bytes = value.text === undefined ? (value.bytes ?? new Uint8Array()) : wide(value.text);
  const isText = value.bytes === undefined;
  const length = isText ? bytes.length / 2 : bytes.length;
  // The six bytes in front count for where the next part begins
  const named = even(Buffer.concat([new Uint8Array(6), wide(name)]));
  const inside = parts.flatMap((part, at) => (at === parts.length - 1 ? [part] : [even(part)]));
  const all = Buffer.concat([named, parts.length === 0 ? bytes : even(bytes), ...inside]);
  all.set(numbers([2, all.length], [2, length], [2, isText ? 1 : 0]));
  return all;
}
/** `1.2.3-beta.4` is 1.2.3.0 in numbers. */
export const numbersOf = (version: string): readonly number[] => {
  const [, ...found] = /^(\d+)\.(\d+)\.(\d+)/u.exec(version) ?? [];
  const all = found.map((text) => Math.min(Number(text), 0xff_ff));
  return [...all, 0, 0, 0, 0].slice(0, 4);
};
function versionOf({ name, program, version }: Said): Uint8Array {
  const [major = 0, minor = 0, patch = 0, build = 0] = numbersOf(version);
  const high = major * 0x1_00_00 + minor;
  const low = patch * 0x1_00_00 + build;
  const fixed = numbers(
    [4, 0xfe_ef_04_bd],
    [4, 0x1_00_00],
    [4, high],
    [4, low],
    [4, high],
    [4, low],
    [4, 0x3f],
    [4, 0],
    // For Windows, and a program
    [4, 0x4_00_04],
    [4, 1],
    [4, 0],
    [4, 0],
    [4, 0],
  );
  const texts = {
    FileDescription: name,
    FileVersion: version,
    InternalName: program,
    OriginalFilename: `${program}.exe`,
    ProductName: name,
    ProductVersion: version,
  };
  const strings = Object.entries(texts).map(([key, text]) => block(key, { text }));
  return block('VS_VERSION_INFO', { bytes: fixed }, [
    block('StringFileInfo', {}, [block('040904b0', {}, strings)]),
    block('VarFileInfo', {}, [block('Translation', { bytes: numbers([2, LANGUAGE], [2, 1200]) })]),
  ]);
}

/** Sharp on every screen, and with the look of the system in what it asks. */
const MANIFEST = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<assembly xmlns="urn:schemas-microsoft-com:asm.v1" manifestVersion="1.0">
<dependency><dependentAssembly><assemblyIdentity type="win32" name="Microsoft.Windows.Common-Controls" version="6.0.0.0" processorArchitecture="*" publicKeyToken="6595b64144ccf1df" language="*"/></dependentAssembly></dependency>
<compatibility xmlns="urn:schemas-microsoft-com:compatibility.v1"><application><supportedOS Id="{8e0f7a12-bfb3-4fe8-b9a5-48fd50a15a9a}"/></application></compatibility>
<application xmlns="urn:schemas-microsoft-com:asm.v3"><windowsSettings>
<dpiAwareness xmlns="http://schemas.microsoft.com/SMI/2016/WindowsSettings">PerMonitorV2</dpiAwareness>
<longPathAware xmlns="http://schemas.microsoft.com/SMI/2016/WindowsSettings">true</longPathAware>
</windowsSettings></application>
<trustInfo xmlns="urn:schemas-microsoft-com:asm.v3"><security><requestedPrivileges><requestedExecutionLevel level="asInvoker" uiAccess="false"/></requestedPrivileges></security></trustInfo>
</assembly>`;

export type Said = { readonly name: string; readonly program: string; readonly version: string };
/** `icons`: PNG pictures by their width, of 256 at most. */
export function dressed(
  program: Uint8Array,
  said: Said,
  icons: ReadonlyMap<number, Uint8Array>,
): Uint8Array {
  const pictures = [...icons].filter(([size]) => size <= 256);
  const lines = pictures.map(([size, bytes], at) =>
    // 256 is written as 0
    numbers(
      [1, size % 256],
      [1, size % 256],
      [2, 0],
      [2, 1],
      [2, 32],
      [4, bytes.length],
      [2, at + 1],
    ),
  );
  const group = Buffer.concat([numbers([2, 0], [2, 1], [2, pictures.length]), ...lines]);
  return withResources(
    program,
    new Map([
      ...(pictures.length === 0
        ? []
        : ([
            [KIND.icon, new Map(pictures.map(([, bytes], at) => [at + 1, bytes]))],
            [KIND.icons, new Map([[1, group]])],
          ] as const)),
      [KIND.version, new Map([[1, versionOf(said)]])],
      [KIND.manifest, new Map([[1, Buffer.from(MANIFEST)]])],
    ]),
  );
}
