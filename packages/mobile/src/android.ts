/** The project for Android, which Android Studio opens. */
import { chmod, copyFile, cp, mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

import { forAndroid, withBase } from '../../core/src/app/languages';
import { usualOf } from '../../core/src/model/localized';
import { read } from '../../core/src/model/read';
import { escaped } from '../../core/src/plist';
import { type App, numbersOf, sideOf } from './app';
import { addScript, layAbout, layPage, OWN } from './files';
import { androidIcon, isLight } from './icon';
import { AndroidId, type AppId, Build } from './model/names';

/** The kind of Android that the app is made for. Google Play wants 36 at least since August 2026. */
const FOR = 36;
/** Android 8. Older ones know no icons of two layers. */
const FROM = 26;

export function androidIdOf(id: AppId): AndroidId {
  const own = id.replaceAll('-', '_');
  const found = read(AndroidId, own);
  if (found === undefined)
    throw new Error(
      `Android does not take the id ${id}. Every part between the dots has to begin with a letter`,
    );
  return found;
}

/** Google Play wants one number that goes up with each version. */
export function codeOf({ version, build }: Pick<App, 'version' | 'build'>): Build {
  if (build !== undefined) return build;
  const [first, second, third] = numbersOf(version);
  // 0.0.0 is what new projects of Vite begin with, and the lowest number is 1
  const code = read(Build, Math.max(1, first * 1_000_000 + second * 1000 + third));
  if (code === undefined)
    throw new Error(`the version ${version} is too high for Google Play. Say \`build\``);
  return code;
}

/** In a text of Android some letters have a meaning of their own. */
export const written = (text: string): string =>
  escaped(text.replaceAll(/["'\\]/gu, String.raw`\$&`).replaceAll(/\s+/gu, ' ')).replace(
    /^[?@]/u,
    String.raw`\$&`,
  );

const NEEDED = {
  camera: { permissions: ['CAMERA'], features: ['camera', 'camera.autofocus'] },
  location: {
    permissions: ['ACCESS_COARSE_LOCATION', 'ACCESS_FINE_LOCATION'],
    features: ['location', 'location.gps', 'location.network'],
  },
  microphone: { permissions: ['RECORD_AUDIO', 'MODIFY_AUDIO_SETTINGS'], features: ['microphone'] },
} as const;

export function manifestOf(app: Pick<App, 'id' | 'allow' | 'orientation'>): string {
  const needed = Object.entries(NEEDED)
    .filter(([name]) => name in app.allow)
    .map(([, one]) => one);
  const permissions = ['INTERNET', ...needed.flatMap((one) => one.permissions)];
  const side = sideOf(app);
  // The app is there for phones without a camera too, where the page finds none
  return `<?xml version="1.0" encoding="utf-8"?>
<manifest xmlns:android="http://schemas.android.com/apk/res/android">
${permissions.map((name) => `    <uses-permission android:name="android.permission.${name}" />\n`).join('')}${needed
    .flatMap((one) => one.features)
    .map(
      (name) =>
        `    <uses-feature android:name="android.hardware.${name}" android:required="false" />\n`,
    )
    .join('')}    <application
        android:allowBackup="true"
        android:enableOnBackInvokedCallback="true"
        android:icon="@mipmap/icon"
        android:label="@string/name"
        android:supportsRtl="true"
        android:theme="@style/App">
        <activity
            android:name="io.okeru.app.MainActivity"
            android:configChanges="colorMode|density|fontScale|keyboard|keyboardHidden|layoutDirection|locale|navigation|orientation|screenLayout|screenSize|smallestScreenSize|touchscreen|uiMode"
            android:exported="true"
            android:launchMode="singleTask"${side === undefined ? '' : `\n            android:screenOrientation="sensor${side === 'portrait' ? 'Portrait' : 'Landscape'}"`}
            android:windowSoftInputMode="adjustResize">
            <intent-filter>
                <action android:name="android.intent.action.MAIN" />
                <category android:name="android.intent.category.LAUNCHER" />
            </intent-filter>
            <intent-filter>
                <action android:name="android.intent.action.VIEW" />
                <category android:name="android.intent.category.DEFAULT" />
                <category android:name="android.intent.category.BROWSABLE" />
                <data android:scheme="${app.id.toLowerCase()}" />
            </intent-filter>
        </activity>
    </application>
</manifest>
`;
}

const gradleOf = (app: Pick<App, 'id' | 'version' | 'build'>): string => `plugins {
    id("com.android.application")
}

android {
    namespace = "io.okeru.app"
    compileSdk = ${String(FOR)}
    defaultConfig {
        applicationId = "${androidIdOf(app.id)}"
        minSdk = ${String(FROM)}
        targetSdk = ${String(FOR)}
        versionCode = ${String(codeOf(app))}
        versionName = "${app.version}"
    }
    androidResources {
        // Without this, files whose names begin with a dot, and folders such as _next and _app, are left out of the app
        ignoreAssetsPattern = "!.DS_Store"
    }
    buildTypes {
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"))
        }
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
}
`;

const resources = (inside: string): string =>
  `<?xml version="1.0" encoding="utf-8"?>\n<resources>\n${inside}</resources>\n`;
const style = (name: string, parent: string, items: Readonly<Record<string, string>>): string =>
  `    <style name="${name}" parent="${parent}">\n${Object.entries(items)
    .map(([item, value]) => `        <item name="android:${item}">${value}</item>\n`)
    .join('')}    </style>\n`;

/** The files with the name, the colours and the icon, by their paths in `res`. */
export function valuesOf({
  short,
  shorts,
  lang,
  background,
}: Pick<App, 'short' | 'shorts' | 'lang' | 'background'>): Readonly<Record<string, string>> {
  const light = String(isLight(background));
  const base = { windowActionBar: 'false', windowNoTitle: 'true' };
  const bars = {
    windowBackground: '@color/background',
    statusBarColor: '@color/background',
    navigationBarColor: '@color/background',
    windowLightStatusBar: light,
  };
  // Every folder for a newer Android has the whole style again, since only one of them counts
  const from27 = {
    ...bars,
    windowLightNavigationBar: light,
    windowLayoutInDisplayCutoutMode: 'shortEdges',
  };
  const hex = background.map((one) => one.toString(16).padStart(2, '0')).join('');
  const called = withBase(short, shorts, lang);
  const names = Object.entries(typeof called === 'string' ? {} : called).map(
    ([tag, name]): [string, string] => [
      `${forAndroid(tag)}/values.xml`,
      resources(`    <string name="name">${written(name)}</string>\n`),
    ],
  );
  return {
    ...Object.fromEntries(names),
    'values/values.xml': resources(
      `    <string name="name">${written(usualOf(called))}</string>\n    <color name="background">#${hex}</color>\n${style('Base', '@android:style/Theme.Material.Light.NoActionBar', base)}${style('App', '@style/Base', bars)}`,
    ),
    'values-v28/values.xml': resources(style('App', '@style/Base', from27)),
    // From here on, the page can know whether the person wants it dark
    'values-v29/values.xml': resources(
      style('Base', '@android:style/Theme.DeviceDefault.DayNight', base),
    ),
    'mipmap-anydpi-v26/icon.xml': `<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@color/background" />
    <foreground android:drawable="@mipmap/icon_front" />
</adaptive-icon>
`,
  };
}

/** Writes the project into `folder`, and gives its path. */
export async function layAndroid(folder: string, app: App): Promise<string> {
  const main = join(folder, 'app/src/main');
  const [assets, res] = [join(main, 'assets'), join(main, 'res')];
  const texts = {
    ...Object.fromEntries(
      Object.entries(valuesOf(app)).map(([path, text]) => [join(res, path), text]),
    ),
    [join(folder, 'app/build.gradle.kts')]: gradleOf(app),
    [join(main, 'AndroidManifest.xml')]: manifestOf(app),
  };
  const front = join(res, 'mipmap-xxxhdpi/icon_front.png');
  await Promise.all(
    [assets, ...[front, ...Object.keys(texts)].map((path) => dirname(path))].map((one) =>
      mkdir(one, { recursive: true }),
    ),
  );
  await Promise.all([
    cp(join(OWN, 'native/android'), folder, { recursive: true }),
    layPage(app.page, join(assets, 'page')).then((pages) => Promise.all(pages.map(addScript))),
    copyFile(join(OWN, 'page.js'), join(assets, 'page.js')),
    layAbout(join(assets, 'okeru.json'), app),
    writeFile(front, androidIcon(app.icon, app.background)),
    ...Object.entries(texts).map(([path, text]) => writeFile(path, text)),
  ]);
  await chmod(join(folder, 'gradlew'), 0o755);
  return folder;
}
