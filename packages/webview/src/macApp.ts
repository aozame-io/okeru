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
  camera: 'NSCameraUsageDescription',
  microphone: 'NSMicrophoneUsageDescription',
};

const isWideOf = (rule: string): boolean => rule.startsWith('http://*.');
/**
 * A Mac lets an app speak to no server that is not encrypted, unless this says so. It has no way to say `local`, or an address of
 * numbers on older ones, so all is let in then, and the window itself looks at each address (`host/src/fetch/addresses.rs`).
 */
function transportFor(rules: readonly string[]): Value | undefined {
  const plain = rules.filter((rule) => rule === 'local' || rule.startsWith('http://'));
  if (plain.length === 0) return undefined;
  // One for the names under it says more than one for the name alone, so it comes last
  const sorted = plain.toSorted((a, b) => Number(isWideOf(a)) - Number(isWideOf(b)));
  const domains = sorted.map((rule): [string, Value] => {
    const isWide = isWideOf(rule);
    const host = URL.parse(rule.replace('*.', '').replace(/:\*$/u, ''))?.hostname ?? '';
    return [
      host,
      {
        NSExceptionAllowsInsecureHTTPLoads: true,
        ...(isWide ? { NSIncludesSubdomains: true } : {}),
      },
    ];
  });
  // `local`, `http://*` and numbers
  if (!domains.every(([host]) => /[^\d.]/u.test(host) && !/[*[]/u.test(host)))
    return { NSAllowsArbitraryLoads: true };
  return { NSExceptionDomains: Object.fromEntries(domains) };
}

/** `short`: what the app is called where there is little room. The Mac tells apps apart by their `id`. */
export function plistFor(
  { id, name, version, program, kinds, fetch = [] }: About,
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
  const reasons = Object.entries(REASONS).flatMap(([what, key]) =>
    Object.entries(allow)
      .filter(([allowed]) => allowed === what)
      .map(([, reason]) => [key, reason === '' ? `${name}: ${what}` : reason] as const),
  );
  const transport = transportFor(fetch);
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
    ...(transport === undefined ? {} : { NSAppTransportSecurity: transport }),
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
