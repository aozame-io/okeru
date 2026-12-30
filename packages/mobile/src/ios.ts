/** The project for iPhone and iPad, which Xcode opens. */
import { copyFile, cp, mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

import { appleStrings, withBase } from '../../core/src/app/languages';
import type { Localized } from '../../core/src/languages';
import { usualOf } from '../../core/src/model/localized';
import { plist, type Value } from '../../core/src/plist';
import { ALLOWABLE } from './about';
import { type App, numbersOf, sideOf } from './app';
import { layAbout, layPage, OWN } from './files';
import { appleIcon } from './icon';
import { projectOf } from './xcode';

const REASONS = {
  camera: 'NSCameraUsageDescription',
  location: 'NSLocationWhenInUseUsageDescription',
  microphone: 'NSMicrophoneUsageDescription',
} as const;

const UPRIGHT = 'UIInterfaceOrientationPortrait';
const SIDEWAYS = ['UIInterfaceOrientationLandscapeLeft', 'UIInterfaceOrientationLandscapeRight'];
const TURNS = {
  portrait: [UPRIGHT],
  landscape: SIDEWAYS,
  any: [UPRIGHT, ...SIDEWAYS],
};

/** What people read of `Info.plist`, which can be in many languages. */
function textsOf({ name, short, shorts, lang, allow }: App): Record<string, Localized> {
  // What the device says when it asks the person. Without it, it ends an app that wants to use one
  const reasons = ALLOWABLE.filter((what) => what in allow).map((what) => {
    const reason = allow[what] ?? '';
    return [REASONS[what], reason === '' ? `${name}: ${what}` : reason] as const;
  });
  const called = withBase(short, shorts, lang);
  // The room under an icon is small
  return { CFBundleName: called, CFBundleDisplayName: called, ...Object.fromEntries(reasons) };
}
/** The files for the languages of the app, by their paths. */
export const stringsOf = (app: App): ReturnType<typeof appleStrings> =>
  appleStrings({ 'InfoPlist.strings': textsOf(app) }, app.lang);

export function infoOf(app: App): Value {
  const { id, version, build } = app;
  const texts = Object.entries(textsOf(app)).map(([key, text]) => [key, usualOf(text)] as const);
  const shown = numbersOf(version).join('.');
  return {
    CFBundleIdentifier: id,
    CFBundleExecutable: '$(EXECUTABLE_NAME)',
    CFBundlePackageType: 'APPL',
    CFBundleInfoDictionaryVersion: '6.0',
    CFBundleShortVersionString: shown,
    CFBundleVersion: build === undefined ? shown : String(build),
    CFBundleDevelopmentRegion: stringsOf(app).region,
    // The dialogs of the system are in the language of the person, whatever that of the page is
    CFBundleAllowMixedLocalizations: true,
    UILaunchScreen: { UIColorName: 'Background' },
    UIApplicationSceneManifest: {
      UIApplicationSupportsMultipleScenes: false,
      UISceneConfigurations: {},
    },
    UISupportedInterfaceOrientations: TURNS[sideOf(app) ?? 'any'],
    // An iPad shows apps beside each other, so they have to go with any side
    'UISupportedInterfaceOrientations~ipad': [
      UPRIGHT,
      'UIInterfaceOrientationPortraitUpsideDown',
      ...SIDEWAYS,
    ],
    ...Object.fromEntries(texts),
  };
}

const INFO = { author: 'xcode', version: 1 };
const contents = (into: string, value: object): Promise<void> =>
  writeFile(join(into, 'Contents.json'), JSON.stringify({ ...value, info: INFO }, null, 2));

/** Writes the project into `folder`, and gives the path of what Xcode opens. */
export async function layIos(folder: string, app: App): Promise<string> {
  const project = join(folder, 'App.xcodeproj');
  const inside = join(folder, 'App');
  const assets = join(inside, 'Assets.xcassets');
  const [icon, colour] = [join(assets, 'AppIcon.appiconset'), join(assets, 'Background.colorset')];
  const strings = [...stringsOf(app).strings].map(
    ([path, text]) => [join(inside, path), text] as const,
  );
  const folders = [project, icon, colour, ...strings.map(([path]) => dirname(path))];
  await Promise.all(folders.map((one) => mkdir(one, { recursive: true })));
  const [red = 0, green = 0, blue = 0] = app.background.map((one) => (one / 255).toFixed(4));
  await Promise.all([
    cp(join(OWN, 'native/ios'), inside, { recursive: true }),
    layPage(app.page, join(inside, 'page')),
    copyFile(join(OWN, 'page.js'), join(inside, 'page.js')),
    layAbout(join(inside, 'okeru.json'), app),
    writeFile(join(inside, 'Info.plist'), plist(infoOf(app))),
    writeFile(
      join(project, 'project.pbxproj'),
      plist(projectOf(app, [...stringsOf(app).strings.keys()])),
    ),
    ...strings.map(([path, text]) => writeFile(path, text)),
    contents(assets, {}),
    writeFile(join(icon, 'icon.png'), appleIcon(app.icon, app.background)),
    contents(icon, {
      images: [{ filename: 'icon.png', idiom: 'universal', platform: 'ios', size: '1024x1024' }],
    }),
    contents(colour, {
      colors: [
        {
          idiom: 'universal',
          color: { 'color-space': 'srgb', components: { red, green, blue, alpha: '1' } },
        },
      ],
    }),
  ]);
  return project;
}
