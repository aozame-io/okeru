/** What makes a folder an app of a Mac: its `Info.plist` and its icon. */
type Handler = { readonly accept?: Readonly<Record<string, string | readonly string[]>> };
export type Manifest = {
  readonly name: string;
  readonly short_name?: string;
  readonly background_color?: string;
  readonly file_handlers?: readonly Handler[];
  readonly icons?: readonly {
    readonly src: string;
    readonly sizes?: string;
    readonly purpose?: string;
  }[];
};

type Value = string | boolean | readonly Value[] | { readonly [name: string]: Value };
export const escaped = (text: string): string =>
  text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
function xml(value: Value): string {
  if (typeof value === 'string') return `<string>${escaped(value)}</string>`;
  if (typeof value === 'boolean') return value ? '<true/>' : '<false/>';
  if (Array.isArray(value)) return `<array>${value.map((one: Value) => xml(one)).join('')}</array>`;
  const entries = Object.entries(value);
  return `<dict>${entries.map(([name, one]) => `<key>${escaped(name)}</key>${xml(one)}`).join('')}</dict>`;
}

/** `id` is a name in the style of `io.example.app` that no other app has: the Mac tells apps apart by it. */
export function plistFor(
  { name, short_name: short = name, file_handlers: handlers = [] }: Manifest,
  { id, version, program }: { id: string; version: string; program: string },
): string {
  const kinds = handlers.flatMap(({ accept = {} }) => Object.entries(accept));
  const types = kinds.map(([type, endings]) => ({
    CFBundleTypeName: type,
    CFBundleTypeExtensions: [endings].flat().map((ending) => ending.replace(/^\./u, '')),
    CFBundleTypeRole: 'Editor',
    // The app is offered for the files, and takes none away from another one
    LSHandlerRank: 'Alternate',
  }));
  const info: Value = {
    CFBundleName: short,
    CFBundleDisplayName: name,
    CFBundleIdentifier: id,
    CFBundleExecutable: program,
    CFBundleIconFile: 'icon.icns',
    CFBundlePackageType: 'APPL',
    CFBundleShortVersionString: version,
    CFBundleVersion: version,
    CFBundleDocumentTypes: types,
    NSHighResolutionCapable: true,
    LSMinimumSystemVersion: '11.0',
  };
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">${xml(info)}</plist>
`;
}

/** The names that an icon file has for PNG pictures of these sizes. */
const SIZES: Readonly<Record<number, string>> = {
  32: 'ic11',
  64: 'ic12',
  128: 'ic07',
  256: 'ic08',
  512: 'ic09',
  1024: 'ic10',
};
/** The PNG pictures, by their width, in one `.icns` file. Those of other sizes have no place in it. */
export function icnsOf(pictures: ReadonlyMap<number, Uint8Array>): Uint8Array {
  const parts = [...pictures].flatMap(([size, bytes]) => {
    const name = SIZES[size];
    return name === undefined ? [] : [part(name, bytes)];
  });
  return part('icns', Buffer.concat(parts));
}
/** Four letters, the length with these eight bytes, and what is in it. */
function part(name: string, bytes: Uint8Array): Uint8Array {
  const head = Buffer.alloc(8);
  head.write(name, 'latin1');
  head.writeUInt32BE(bytes.length + 8, 4);
  return Buffer.concat([head, bytes]);
}
