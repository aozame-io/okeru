/** `App.xcodeproj`, which says what the app is built of, and how. */
import type { Value } from '../../core/src/plist';
import type { App } from './app';

/** Xcode finds the parts of a project by such names. Any will do, as long as each is another one. */
const key = (number: number): string => number.toString(16).toUpperCase().padStart(24, '0');
const PROJECT = key(1);
const TARGET = key(2);
const TOP = key(3);
const PRODUCTS = key(4);
const PRODUCT = key(5);
const SOURCES = key(6);
const RESOURCES = key(7);
const WAYS = key(8);
const APP_WAYS = key(9);
const FOLDER = key(10);

const sourcesOf = (names: readonly string[], kind: string, phase?: string): Source[] =>
  names.map((name) => ({ name, kind, phase }));
type Source = { name: string; kind: string; phase: string | undefined };
const FILES: readonly (readonly [Source, { file: string; use: string }])[] = [
  ...sourcesOf(
    ['App.swift', 'PageController.swift', 'PageFiles.swift'],
    'sourcecode.swift',
    SOURCES,
  ),
  ...sourcesOf(['Assets.xcassets'], 'folder.assetcatalog', RESOURCES),
  // A folder as it is. Xcode would put the files of a group all into one
  ...sourcesOf(['page'], 'folder', RESOURCES),
  ...sourcesOf(['page.js'], 'sourcecode.javascript', RESOURCES),
  ...sourcesOf(['okeru.json'], 'text.json', RESOURCES),
  ...sourcesOf(['Info.plist'], 'text.plist.xml'),
].map((one, at) => [one, { file: key(0x1_00 + at), use: key(0x2_00 + at) }]);

/** `ja.lproj/InfoPlist.strings` and the others: to Xcode they are one file in many languages. */
const VARIANTS = key(11);
const VARIANTS_USE = key(12);
const variantKey = (at: number): string => key(0x5_00 + at);
const variantsOf = (paths: readonly string[]): Record<string, Value> =>
  paths.length === 0
    ? {}
    : {
        [VARIANTS]: {
          isa: 'PBXVariantGroup',
          children: paths.map((_, at) => variantKey(at)),
          name: 'InfoPlist.strings',
          sourceTree: '<group>',
        },
        [VARIANTS_USE]: { isa: 'PBXBuildFile', fileRef: VARIANTS },
        ...Object.fromEntries(
          paths.map((path, at) => [
            variantKey(at),
            {
              isa: 'PBXFileReference',
              lastKnownFileType: 'text.plist.strings',
              name: languageOf(path),
              path,
              sourceTree: '<group>',
            },
          ]),
        ),
      };
const languageOf = (path: string): string => path.replace(/\.lproj\/.*$/u, '');

const group = (
  children: readonly string[],
  rest: Readonly<Record<string, string>> = {},
): Value => ({
  isa: 'PBXGroup',
  children,
  sourceTree: '<group>',
  ...rest,
});
const phaseOf = (isa: string, phase: string, more: readonly string[] = []): Value => ({
  isa,
  buildActionMask: '2147483647',
  files: [...FILES.filter(([one]) => one.phase === phase).map(([, { use }]) => use), ...more],
  runOnlyForDeploymentPostprocessing: '0',
});
const waysOf = (names: readonly string[]): Value => ({
  isa: 'XCConfigurationList',
  buildConfigurations: names,
  defaultConfigurationIsVisible: '0',
  defaultConfigurationName: 'Release',
});
const wayOf = (name: string, buildSettings: Value): Value => ({
  isa: 'XCBuildConfiguration',
  name,
  buildSettings,
});

const DEBUG = {
  ONLY_ACTIVE_ARCH: 'YES',
  SWIFT_OPTIMIZATION_LEVEL: '-Onone',
  SWIFT_ACTIVE_COMPILATION_CONDITIONS: 'DEBUG',
  DEBUG_INFORMATION_FORMAT: 'dwarf',
};
const RELEASE = {
  SWIFT_COMPILATION_MODE: 'wholemodule',
  DEBUG_INFORMATION_FORMAT: 'dwarf-with-dsym',
  VALIDATE_PRODUCT: 'YES',
};
const settingsOf = ({ id, devices, team }: Said): Readonly<Record<string, string>> => ({
  SDKROOT: 'iphoneos',
  SUPPORTED_PLATFORMS: 'iphoneos iphonesimulator',
  IPHONEOS_DEPLOYMENT_TARGET: '16.0',
  TARGETED_DEVICE_FAMILY: (['iphone', 'ipad'] as const)
    .flatMap((device, at) => (devices.includes(device) ? [String(at + 1)] : []))
    .join(','),
  PRODUCT_BUNDLE_IDENTIFIER: id,
  PRODUCT_NAME: 'App',
  INFOPLIST_FILE: 'App/Info.plist',
  GENERATE_INFOPLIST_FILE: 'NO',
  ASSETCATALOG_COMPILER_APPICON_NAME: 'AppIcon',
  CODE_SIGN_STYLE: 'Automatic',
  ...(team === undefined ? {} : { DEVELOPMENT_TEAM: team }),
  SWIFT_VERSION: '5.0',
  SUPPORTS_MACCATALYST: 'NO',
  ENABLE_USER_SCRIPT_SANDBOXING: 'YES',
  ALWAYS_SEARCH_USER_PATHS: 'NO',
});

type Said = Pick<App, 'id' | 'devices' | 'team'>;
/** `strings`: the paths of `InfoPlist.strings` in each language. */
export function projectOf(app: Said, strings: readonly string[] = []): Value {
  const isLocalized = strings.length > 0;
  const settings = settingsOf(app);
  const files = FILES.flatMap(([{ name, kind, phase }, { file, use }]): [string, Value][] => [
    [file, { isa: 'PBXFileReference', lastKnownFileType: kind, path: name, sourceTree: '<group>' }],
    ...(phase === undefined
      ? []
      : ([[use, { isa: 'PBXBuildFile', fileRef: file }]] satisfies [string, Value][])),
  ]);
  return {
    archiveVersion: '1',
    classes: {},
    // Of Xcode 14, which newer ones open too
    objectVersion: '56',
    rootObject: PROJECT,
    objects: {
      ...Object.fromEntries(files),
      ...variantsOf(strings),
      [PROJECT]: {
        isa: 'PBXProject',
        attributes: { BuildIndependentTargetsInParallel: '1' },
        buildConfigurationList: WAYS,
        compatibilityVersion: 'Xcode 14.0',
        developmentRegion: 'en',
        hasScannedForEncodings: '0',
        knownRegions: [...new Set(['en', 'Base', ...strings.map((path) => languageOf(path))])],
        mainGroup: TOP,
        productRefGroup: PRODUCTS,
        projectDirPath: '',
        projectRoot: '',
        targets: [TARGET],
      },
      [TARGET]: {
        isa: 'PBXNativeTarget',
        name: 'App',
        productName: 'App',
        productReference: PRODUCT,
        productType: 'com.apple.product-type.application',
        buildConfigurationList: APP_WAYS,
        buildPhases: [SOURCES, RESOURCES],
        buildRules: [],
        dependencies: [],
      },
      [TOP]: group([FOLDER, PRODUCTS]),
      [FOLDER]: group([...FILES.map(([, { file }]) => file), ...(isLocalized ? [VARIANTS] : [])], {
        path: 'App',
      }),
      [PRODUCTS]: group([PRODUCT], { name: 'Products' }),
      [PRODUCT]: {
        isa: 'PBXFileReference',
        explicitFileType: 'wrapper.application',
        includeInIndex: '0',
        path: 'App.app',
        sourceTree: 'BUILT_PRODUCTS_DIR',
      },
      [SOURCES]: phaseOf('PBXSourcesBuildPhase', SOURCES),
      [RESOURCES]: phaseOf('PBXResourcesBuildPhase', RESOURCES, isLocalized ? [VARIANTS_USE] : []),
      [WAYS]: waysOf([key(0x3_00), key(0x3_01)]),
      [key(0x3_00)]: wayOf('Debug', {}),
      [key(0x3_01)]: wayOf('Release', {}),
      [APP_WAYS]: waysOf([key(0x4_00), key(0x4_01)]),
      [key(0x4_00)]: wayOf('Debug', { ...settings, ...DEBUG }),
      [key(0x4_01)]: wayOf('Release', { ...settings, ...RELEASE }),
    },
  };
}
