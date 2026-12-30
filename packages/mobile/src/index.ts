/**
 * Puts a built web app into projects for phones and tablets: `ios/App.xcodeproj` for iPhone and iPad, and `android` for Android.
 * All that is to be said of the app is in its manifest already.
 *
 * It runs on Node too, so there is no `Bun.*` here.
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { manifestIn } from '../../core/src/app/manifestIn';
import { MARK, clear } from '../../core/src/folder';
import { isIn } from '../../core/src/isIn';
import { read } from '../../core/src/model/read';
import { drawingOf } from '../../core/src/picture/drawing';
import { colourOf } from '../../core/src/picture/icons';
import { ALLOWABLE } from './about';
import { androidIdOf, codeOf, layAndroid } from './android';
import type { App } from './app';
import { pictureOf, squareOne } from './icon';
import { layIos } from './ios';
import { Language } from './model/names';
import { settingsOf, tell } from './model/options';
import type { PackOptions } from './options';

export { open, type OpenOptions } from './open';
export type { PackOptions } from './options';

/** The paths of what Xcode and Android Studio open. */
export type Projects = { ios?: string; android?: string };

export async function pack(options: PackOptions): Promise<Projects> {
  const settings = settingsOf(options);
  const { page, outdir, devices } = settings;
  if (isIn(outdir, page) || isIn(page, outdir))
    throw new Error('the web app and what is made of it cannot lie in one another');
  const said = await manifestIn(page, { root: '.' });
  said.notes.forEach((note) => tell(note));
  const from = settings.icon ?? (said.icon === undefined ? undefined : join(page, said.icon));
  if (from === undefined)
    throw new Error(
      'the app has no icon. Put a picture into `icons` of the manifest, or say `icon` with the path of an SVG or of a picture of 1024x1024',
    );
  const drawing = settings.icon === undefined ? said.drawing : await drawingOf(from, '.');
  const icon =
    drawing === undefined ? pictureOf(await readFile(from), from) : squareOne(drawing.whole, from);
  const isIos = devices.includes('iphone') || devices.includes('ipad');
  const isAndroid = devices.includes('android');
  if (isIos && icon.width < 1024)
    tell(
      `the icon is made of ${from}, which is only ${String(icon.width)} wide, and looks blurred in the App Store. Say \`icon\` with the path of an SVG or of a picture of 1024x1024`,
    );
  const silent = ALLOWABLE.filter((what) => what in settings.allow && settings.allow[what] === '');
  if (isIos && silent.length > 0)
    tell(
      `iPhones ask people whether the app may use ${silent.join(', ')}, and show them why. Say it in \`allow\`, such as { ${silent[0] ?? ''}: 'To …' }`,
    );
  const app: App = {
    ...settings,
    ...said,
    // Not with its brand, since one of a computer can be longer
    build: settings.build,
    team: settings.team,
    page,
    icon,
    lang: read(Language, said.lang),
    background: colourOf(said.background) ?? [255, 255, 255],
  };
  // What Android does not take is to be known before the folder is made anew
  if (isAndroid) {
    const own: string = androidIdOf(app.id);
    if (own !== String(app.id))
      tell(`for Android, the id is ${own}, since there can be no - in it`);
    codeOf(app);
  }
  await clear(outdir, outdir);
  await mkdir(outdir, { recursive: true });
  // The first one, so that a folder that was left half made can be made anew
  await writeFile(join(outdir, MARK), JSON.stringify({ id: app.id, devices }));
  const [ios, android] = await Promise.all([
    isIos ? layIos(join(outdir, 'ios'), app) : undefined,
    isAndroid ? layAndroid(join(outdir, 'android'), app) : undefined,
  ]);
  return { ...(ios === undefined ? {} : { ios }), ...(android === undefined ? {} : { android }) };
}
