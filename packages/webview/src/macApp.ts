/** What makes a folder an app of a Mac: its `Info.plist` and its icon. */
import { appleStrings, withBase } from '../../core/src/app/languages';
import type { Localized } from '../../core/src/languages';
import { usualOf } from '../../core/src/model/localized';
import { plist, type Value } from '../../core/src/plist';
import type { Allowable } from './about';
import type { About } from './model/about';
import { run } from './run';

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
  bluetooth: ['NSBluetoothAlwaysUsageDescription'],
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
  network: ['NSLocalNetworkUsageDescription'],
};

/** As they were checked: what needs none has an empty one. */
type Reasons = Readonly<Partial<Record<Allowable, Localized>>>;
/** Those that the person is asked about, and that say nothing of why. The person would read only the name of the app and one such word. */
export const withoutReason = (allow: Reasons): string[] =>
  Object.entries(allow).flatMap(([what, reason]) =>
    what in REASONS && reason === '' ? [what] : [],
  );

const isWideOf = (rule: string): boolean => rule.startsWith('http://*.');
/**
 * A Mac lets an app speak to no server that is not encrypted, unless this says so. It has no way to say `local`, or an address of
 * numbers on older ones, so all is let in then, and the window itself looks at each address (`host/src/host/connect.rs`).
 */
function transportFor(rules: readonly string[], findsDevices: boolean): Value | undefined {
  const plain = rules.filter(
    (rule) => rule === 'local' || rule === 'all' || rule.startsWith('http://'),
  );
  // Without it a Mac lets the page speak to no device whose answers are not encrypted, and few devices can do that
  const near: Record<string, Value> = findsDevices ? { NSAllowsLocalNetworking: true } : {};
  if (plain.length === 0) return findsDevices ? near : undefined;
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
  // `local`, `all`, `http://*` and numbers
  if (!domains.every(([host]) => /[^\d.]/u.test(host) && !/[*[]/u.test(host)))
    return { NSAllowsArbitraryLoads: true };
  return { ...near, NSExceptionDomains: Object.fromEntries(domains) };
}
/** What this Mac calls the files that end so. One that it does not know gets a name that begins with `dyn.` */
export async function typesOf(endings: readonly string[]): Promise<ReadonlyMap<string, string>> {
  const all = [...new Set(endings)];
  if (all.length === 0) return new Map();
  // JavaScript here knows no name of that framework, so it is asked for by the class
  const script = `$.NSBundle.bundleWithPath('/System/Library/Frameworks/UniformTypeIdentifiers.framework').load;
    const type = $.NSClassFromString('UTType');
    function run(all) { return all.map((one) => ObjC.unwrap(type.typeWithFilenameExtension(one).identifier)).join('\\n'); }`;
  const said = await run('osascript', '-l', 'JavaScript', '-e', script, ...all);
  const names = said.trim().split('\n');
  return new Map(all.map((ending, at) => [ending, names[at] ?? '']));
}
/** A Mac drops all before a slash, and this only looks like one. */
const entryOf = (name: string): string => name.replaceAll('/', '\u{2215}');
/** The entries in the menu of a file (`host/src/menus/services.rs`), and the kinds of files that no Mac knows. */
function servicesOf(
  { id, fileMenu }: About,
  types: ReadonlyMap<string, string>,
): Readonly<Record<string, Value>> {
  if (fileMenu.length === 0) return {};
  const isKnown = (ending: string): boolean => /^(?!dyn\.)./u.test(types.get(ending) ?? '');
  const typeOf = (ending: string): string =>
    (isKnown(ending) ? types.get(ending) : undefined) ?? `${id}.${ending}`;
  const unknown = [...new Set(fileMenu.flatMap(({ files }) => files))].filter(
    (ending) => !isKnown(ending),
  );
  return {
    NSServices: fileMenu.map(({ name, files }, at) => ({
      NSMessage: 'okeruOpen',
      NSMenuItem: { default: entryOf(usualOf(name)) },
      NSUserData: String(at),
      NSSendFileTypes: [...new Set(files.map((ending) => typeOf(ending)))],
      // Without it, a Mac does not show the entry
      NSRequiredContext: {},
    })),
    UTImportedTypeDeclarations: unknown.map((ending) => ({
      UTTypeIdentifier: typeOf(ending),
      UTTypeConformsTo: ['public.data'],
      UTTypeTagSpecification: { 'public.filename-extension': [ending] },
    })),
  };
}

/**
 * `short`: what the app is called where there is little room. The Mac tells apps apart by their `id`. `strings`: the files for the languages
 * of the app, by their paths beside the page.
 */
export function plistFor(
  about: About,
  {
    short,
    shorts = {},
    allow = {},
    types = new Map(),
  }: {
    short: string;
    shorts?: Readonly<Record<string, string>> | undefined;
    allow?: Reasons;
    types?: ReadonlyMap<string, string>;
  },
): { info: string; strings: ReadonlyMap<string, string> } {
  const {
    id,
    name,
    names = {},
    lang,
    fileMenu,
    version,
    program,
    kinds: opened,
    links,
    services,
    connect = [],
    sites = [],
  } = about;
  const kinds = opened.map(({ type, endings }) => ({
    CFBundleTypeName: type,
    CFBundleTypeExtensions: endings,
    CFBundleTypeRole: 'Editor',
    // The app is offered for the files, and takes none away from another one
    LSHandlerRank: 'Alternate',
  }));
  const schemes = links.map(({ scheme }) => scheme);
  // What the Mac says when it asks the person. Without it, it ends an app that wants to use one
  const reasons = Object.entries(REASONS).flatMap(([what, keys]) =>
    Object.entries(allow)
      .filter(([allowed]) => allowed === what)
      .flatMap(([, reason]) =>
        keys.map((key) => [key, reason === '' ? `${name}: ${what}` : reason] as const),
      ),
  );
  const texts: Record<string, Localized> = {
    CFBundleName: withBase(short, shorts, lang),
    CFBundleDisplayName: withBase(name, names, lang),
    ...Object.fromEntries(reasons),
  };
  const entries = fileMenu.map(({ name: called }): [string, Localized] => [
    entryOf(usualOf(called)),
    typeof called === 'string'
      ? entryOf(called)
      : Object.fromEntries(Object.entries(called).map(([tag, one]) => [tag, entryOf(one)])),
  ]);
  const { region, strings } = appleStrings(
    { 'InfoPlist.strings': texts, 'ServicesMenu.strings': Object.fromEntries(entries) },
    lang,
  );
  const transport = transportFor([...connect, ...sites], services.length > 0);
  const info: Value = {
    CFBundleDevelopmentRegion: region,
    // What the system itself writes, such as in its dialogs, is in the language of the person, whatever those of the app are
    CFBundleAllowMixedLocalizations: true,
    CFBundleIdentifier: id,
    CFBundleExecutable: program,
    CFBundleIconFile: 'icon.icns',
    CFBundlePackageType: 'APPL',
    CFBundleShortVersionString: version,
    CFBundleVersion: version,
    CFBundleDocumentTypes: kinds,
    ...(schemes.length === 0
      ? {}
      : { CFBundleURLTypes: [{ CFBundleURLName: id, CFBundleURLSchemes: schemes }] }),
    NSHighResolutionCapable: true,
    LSMinimumSystemVersion: '11.0',
    ...Object.fromEntries(Object.entries(texts).map(([key, text]) => [key, usualOf(text)])),
    // Finder looks for the names in other languages only when this one is that of the folder
    CFBundleName: short,
    CFBundleDisplayName: name,
    ...(strings.size === 0 ? {} : { LSHasLocalizedDisplayName: true }),
    ...(transport === undefined ? {} : { NSAppTransportSecurity: transport }),
    ...servicesOf(about, types),
    ...(services.length === 0
      ? {}
      : {
          NSBonjourServices: services,
        }),
  };
  return { info: plist(info), strings };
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
