/** What makes a folder an app of a Mac: its `Info.plist` and its icon. */
import type { Allow } from './about';
import type { About } from './model/about';

export type Value = string | boolean | readonly Value[] | { readonly [name: string]: Value };
export const escaped = (text: string): string =>
  text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
function xml(value: Value): string {
  if (typeof value === 'string') return `<string>${escaped(value)}</string>`;
  if (typeof value === 'boolean') return value ? '<true/>' : '<false/>';
  if (Array.isArray(value)) return `<array>${value.map((one: Value) => xml(one)).join('')}</array>`;
  const entries = Object.entries(value);
  return `<dict>${entries.map(([name, one]) => `<key>${escaped(name)}</key>${xml(one)}`).join('')}</dict>`;
}
/** A file of the kind that Apple's systems and tools read. */
export const plist = (value: Value): string => `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">${xml(value)}</plist>
`;

/** An app that is notarized gets these only when what signed it says so, whatever the person answers. */
const ENTITLEMENTS = {
  camera: 'com.apple.security.device.camera',
  microphone: 'com.apple.security.device.audio-input',
};
export const entitlementsFor = ({ allow }: Pick<About, 'allow'>): string =>
  plist(
    Object.fromEntries(
      Object.entries(ENTITLEMENTS).flatMap(([what, name]) =>
        allow.some((one) => one === what) ? [[name, true]] : [],
      ),
    ),
  );

const REASONS = {
  camera: ['NSCameraUsageDescription'],
  // It asks for each of them by itself, when the app first goes there without the person having chosen it
  files: [
    'NSDesktopFolderUsageDescription',
    'NSDocumentsFolderUsageDescription',
    'NSDownloadsFolderUsageDescription',
    'NSNetworkVolumesUsageDescription',
    'NSRemovableVolumesUsageDescription',
  ],
  microphone: ['NSMicrophoneUsageDescription'],
};

/** `short`: what the app is called where there is little room. The Mac tells apps apart by their `id`. */
export function plistFor(
  { id, name, version, program, kinds }: About,
  { short, allow = {} }: { short: string; allow?: Allow },
): string {
  const types = kinds.map(({ type, endings }) => ({
    CFBundleTypeName: type,
    CFBundleTypeExtensions: endings,
    CFBundleTypeRole: 'Editor',
    // The app is offered for the files, and takes none away from another one
    LSHandlerRank: 'Alternate',
  }));
  // What the Mac says when it asks the person. Without it, it ends an app that wants to use one
  const reasons = Object.entries(REASONS).flatMap(([what, keys]) =>
    Object.entries(allow)
      .filter(([allowed]) => allowed === what)
      .flatMap(([, reason]) =>
        keys.map((key) => [key, reason === '' ? `${name}: ${what}` : reason] as const),
      ),
  );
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
    ...Object.fromEntries(reasons),
  };
  return plist(info);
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
