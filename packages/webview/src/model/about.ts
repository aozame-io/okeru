/** `okeru.json`, which lies beside the window: what the window (`host/src/app/about.rs`) and the installers have to know of the app. */
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

import {
  array,
  boolean,
  type InferOutput,
  object,
  optional,
  parse,
  picklist,
  tuple,
} from 'valibot';

import { MARK } from '../../../core/src/folder';
import {
  AppId,
  AppName,
  Language,
  Names,
  FileEnding,
  PageAddress,
  PagePath,
  Kind,
  Links,
  Shortcut,
} from '../../../core/src/model/app';
import { localized } from '../../../core/src/model/localized';
import { DiskPath } from '../../../core/src/model/names';
import { checked, jsonIn } from '../../../core/src/model/read';
import { text } from '../../../core/src/model/text';
import {
  Command,
  CommandName,
  ConnectRule,
  SiteRule,
  FolderName,
  Maker,
  Port,
  ProgramName,
  ServiceType,
  Shade,
  Version,
  What,
} from './names';
import { InstallerTexts, WindowTexts } from './texts';
import { UpdateSource } from './update';

const FileMenu = object({ name: localized(AppName), url: PageAddress, files: array(FileEnding) });

const About = object({
  id: AppId,
  name: AppName,
  /** What it is called in other languages. */
  names: optional(Names),
  /** The language that it is in by itself. */
  lang: optional(Language),
  /** What the window says in other words, or in more languages (`host/src/app/texts.rs`). */
  texts: optional(WindowTexts),
  /** What the installer for Windows says in other words, or in more languages. */
  installerTexts: optional(InstallerTexts),
  program: ProgramName,
  version: Version,
  /** Where the largest picture is in the page. */
  icon: optional(PagePath),
  /** Red, green and blue. */
  background: optional(tuple([Shade, Shade, Shade])),
  /** What opens the app in a terminal, once the person wants it. */
  command: optional(CommandName),
  /** The page paints the title bar itself. */
  overlay: optional(boolean()),
  /** On a Mac the page gets the click that brings its window to the front. */
  clickThrough: optional(boolean()),
  /** What goes wrong is written down (`host/src/app/log.rs`). */
  errorLog: optional(boolean()),
  backgroundDark: optional(tuple([Shade, Shade, Shade])),
  /** The files that the app opens. */
  kinds: array(Kind),
  /** The links that open the app, such as `notes://item/3`. */
  links: optional(array(Links), []),
  /** What is opened comes to the window that is there, and no other one opens. */
  reuses: optional(boolean(), false),
  allow: array(What),
  /** What the page may run without `any-command`. */
  runs: optional(array(Command)),
  /** What it may use of the disk besides what the person chooses. */
  files: optional(object({ read: array(FolderName), write: array(FolderName) })),
  /** Where the page may connect to. Without it, it stays with the files of the app. */
  connect: optional(array(ConnectRule)),
  /** Which sites open in a window of the app. */
  sites: optional(array(SiteRule)),
  /** What the menu of its icon has. */
  shortcuts: optional(array(Shortcut), []),
  /** What the app has in the menu of a file. */
  fileMenu: optional(array(FileMenu), []),
  /** What the app looks for on the network. The page can look for nothing else. */
  services: optional(array(ServiceType), []),
  /** Where newer versions are, for an app that looks for them. */
  update: optional(UpdateSource),
  /** The server that the page comes from while the app is being made (`dev.ts`). pack() never writes it. */
  dev: optional(Port),
  /** A test chooses the files in place of a person. Only the copy of an app that `open()` makes for itself (`test/copy.ts`) has it. */
  test: optional(boolean()),
  /** How the program of whoever makes the app speaks, which lies beside the window (`helperOf`). `frames`: as the crate `okeru` does. */
  helper: optional(picklist(['lines', 'frames'])),
});
export type About = InferOutput<typeof About>;

/** Throws for what cannot be. `about`: what pack() has put together. */
export function aboutOf(about: unknown): About {
  const found = checked(About, about);
  if ('wrong' in found) throw new Error(found.wrong);
  return found.value;
}

/** What pack() wrote. `undefined` where there is no app. One that another version made may have other things in it. */
export async function aboutIn(home: string): Promise<About | undefined> {
  let written: string;
  try {
    written = await readFile(join(home, MARK), 'utf8');
  } catch {
    return undefined;
  }
  try {
    return aboutOf(jsonIn(written));
  } catch (error) {
    const why = error instanceof Error ? error.message : String(error);
    throw new Error(
      `${join(home, MARK)} is not as this version writes it. Make the app again: ${why}`,
      {
        cause: error,
      },
    );
  }
}

/** What each kind of installer is made of. */
const Installer = object({
  about: About,
  /** What lies beside the window, with it. */
  home: DiskPath,
  /** Whoever makes the app. */
  maker: Maker,
  /** The path of the terms that the app is given out under. */
  license: optional(localized(DiskPath)),
  /** Whether whoever installs the app is asked for whom, and where to. */
  choices: boolean(),
  /** The path of a PNG picture, which is shown beside or behind what is said. */
  picture: optional(DiskPath),
  /** What is said first. */
  welcome: optional(localized(text('Welcome', { min: 0, max: 100_000 }))),
  outdir: DiskPath,
});
export type Installer = InferOutput<typeof Installer>;
/** Its parts have been checked already, or are put together of such. */
export const installerOf = (parts: unknown): Installer => parse(Installer, parts);
