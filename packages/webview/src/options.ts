/** What is said to `pack` and to `makeInstaller`, for whoever writes it. It is checked in `model/options.ts`. */
import type { Manifest } from '../../core/src/app/manifest';
import type { Localized } from '../../core/src/languages';
import type { Allow } from './about';
import type { WebviewTexts } from './texts';

export type PackOptions = {
  /** The folder with the built web app: `index.html` lies in it, and `manifest.webmanifest` (or `manifest.json`), if there is one. */
  page: string;
  /**
   * The web app manifest. Left out, the one in the folder is used. Without one, the name is the title of index.html or the name in
   * package.json.
   */
  manifest?: Manifest;
  /**
   * The picture that the icon is made of: an SVG, or a square PNG, WebP, AVIF, GIF or JPEG of 512x512 or more. Left out, it is the one
   * in the manifest, or else the finest of `icon.svg`, `icon.png` and so on in the folder of files that are served as they are (public,
   * or static in SvelteKit). The path is counted from `root`.
   */
  icon?: string;
  /** The folder of the app, where its package.json is. In a monorepo, not that of the whole repository. */
  root?: string;
  /** Written anew each time. A folder with other things in it is left alone, and is an error. */
  outdir: string;
  /** What the app is called among all apps, such as `io.example.app`. Keep it: what the app stores is found by it. */
  id: string;
  /** Such as `1.2.3`. The systems show it. */
  version?: string;
  /**
   * What the app uses, such as `{ camera: 'To show you to the others' }`: `any-command`, `apps`, `awake`, `badge`, `bluetooth`, `camera`, `clipboard`, `device`, `files`, `identity`, `idle`, `load`, `location`, `login`,
   * `microphone`, `network`, `notifications`, `paste`, `power`, `screen`, `secrets`, `shortcuts`, `threads`, `top`, `transparent`, `tray` and `usb`. Macs show the text when they ask for Bluetooth, the camera, the microphone or the network, in many languages if you like: `{ camera: { en: 'To take photos', ja: '写真を撮るため' } }`, where English is for all others. `true` is for what nobody is asked about. The page gets nothing else.
   */
  allow?: Allow;
  /**
   * The only commands that the page may run, each in full: `[['sw_vers', '-productVersion'], ['ffprobe', '<file>']]`. `<file>` stands for one
   * file or folder that the person has chosen, and `*` for any argument that is no option. They run in the home folder of the person. With
   * `any-command` in `allow`, the page may run all others too.
   */
  mayRun?: readonly (readonly string[])[];
  /**
   * Which files the app may use besides those that the person chooses, for `allow: { files: '' }`. Each is a folder: `documents`,
   * `documents/Notes` (also `desktop`, `downloads`, `home`, `music`, `pictures`, `temp` and `videos`), a whole path, or `all`.
   */
  files?: FileRules;
  /**
   * Where the page may connect to, with all that it loads and sends: `https://api.example.com`, `https://*.example.com`, `https://*` for
   * what the web has with `https`, or `all`. Without it, the page has only the files of the app. For `appFetch()`, what is on this computer
   * and on the network at home is only there when its address is written, or `local` for all of it.
   */
  connect?: readonly string[];
  /**
   * The sites of others that open in a window of the app instead of in the browser: `https://help.example.com` or
   * `https://*.example.com`. They get nothing of the app. The page opens them as any other address, with a link or `window.open()`.
   */
  sites?: readonly string[];
  /**
   * What opens the app in a terminal, such as `notes` for `notes ./folder`. The page puts it there with `setCommand()` when the person
   * wants it. The file of the program is called the same.
   */
  command?: string;
  /** What the app looks for on the network, such as `['_ipp._tcp']` for printers. It takes `network` in `allow`, too. */
  services?: readonly string[];
  /** Entries of the app in the menu that Explorer and the Finder show for a file. They are there once the app is installed. */
  fileMenu?: readonly FileMenu[];
  /**
   * A program of your own that comes with the app, and the only one that the page can run. Either the folder of a crate in Rust, which is
   * built with the app and whose functions the page imports from `@okeru/helper`, or the path of a program in any language that is built
   * already, which the page talks to with `callHelper()`. On Windows `.exe` can be left out.
   */
  helper?: string;
  /**
   * On a Mac, a click into a window that is behind another one only brings it to the front. With this the page gets that click, too, so
   * that a tab can be dragged out of it at once. A button there is pressed by it as well. The other systems always do so.
   */
  clickThrough?: boolean;
  /**
   * Writes down on the computer of the person what goes wrong: errors of the page that nobody has caught, and crashes. `showErrorLog()` of the
   * page shows them the file, which they can send to you. It is sent nowhere by itself.
   */
  errorLog?: boolean;
  /**
   * Other words, or other languages, for what the installer for Windows says: `{ installer: { onlyMe: { ko: '나만' } } }`.
   */
  texts?: WebviewTexts;
  /** Where the app finds newer versions of itself, once its page calls `startPwa()`. Without it, it never looks for one. */
  update?: UpdateSource;
};

type FileRules = {
  read?: 'all' | readonly string[];
  /** The app may read these, too. */
  write?: 'all' | readonly string[];
};
type FileMenu = {
  /** What the entry says, such as `Resize with Photos`, or `{ en: 'Resize', ja: '縮小' }`. */
  name: Localized;
  /** The page of the app that gets the file, such as `/resize`. */
  url: string;
  /** How the names of these files end, such as `['.png', '.jpg']`. */
  files: readonly string[];
};
export type UpdateSource = {
  /** The folder on a server that you put newer versions into, such as `https://example.com/app`. It has to be https. */
  from: string;
  /** What `okeru-webview update-key` says. The app takes only what was signed with the secret key that belongs to it. */
  publicKey: string;
};

export type InstallerOptions = {
  /** What `pack` gave, or the folder that it wrote. */
  app: string;
  /** Where the installer is written. */
  outdir: string;
  /** Who makes the app, such as `Example <hello@example.com>`. The systems show it. */
  maker?: string;
  /**
   * Whoever installs the app can choose: only for oneself or for everyone, and on Windows the folder. On a Mac this makes a `.pkg`
   * instead of a `.dmg`. Without it, Windows asks nothing and installs the app at once.
   */
  choices?: boolean;
  /** The path of the terms of the app, a text, or `{ en: 'terms.txt', ja: 'terms.ja.txt' }`. A `.dmg` and Linux have only one of them. One has to agree to them, except in a `.dmg` and on Linux, where they lie beside the app. */
  license?: Localized;
  /** The path of a text that is shown first, on Windows and in a `.pkg`, or one for each language. */
  welcome?: Localized;
  /** The path of a PNG picture: on Windows at the side (164 by 314), in a `.dmg` (640 by 400) and in a `.pkg` behind it. */
  picture?: string;
  /**
   * Signs the app and the installer, and on a Mac has Apple check them (notarize), so that they open on other computers. It takes a
   * certificate: of the keychain or the store of this computer, or of the environment (`OKERU_APPLE_CERTIFICATE` and others). No secret
   * goes in here. On Linux there is nothing to sign.
   */
  sign?: boolean | SignOptions;
  /**
   * Makes a package for the Microsoft Store instead, an `.msix`. The Store signs it, so it takes no certificate. Only on Windows. In
   * `okeru.config.ts` this only says how the Store knows the app, and `okeru-webview installer --store` makes the package.
   */
  store?: StoreOptions;
};

/** Partner Center shows the first three under "Product identity", once you have reserved the name of the app there. */
export type StoreOptions = {
  /** `Package/Identity/Name`, such as `12345Example.Notes`. */
  name: string;
  /** `Package/Identity/Publisher`, such as `CN=01234567-89AB-CDEF-0123-456789ABCDEF`. */
  publisher: string;
  /** `Package/Properties/PublisherDisplayName`. */
  publisherName: string;
  /** The languages of the app, the main one first, such as `['ja', 'en-us']`. Left out, they are those that the app has a name in, or else `lang` of the manifest, or `en-us`. */
  languages?: readonly string[];
};

/** Nothing of it is needed where there is only one certificate. */
export type SignOptions = {
  mac?: {
    /** The team that the certificate belongs to, such as `ABCDE12345`, where there are those of several. */
    team?: string;
    /** What the key for notarizing is called in the keychain. Without it, it is `okeru`. */
    profile?: string;
    /** `false`: it is signed, but Apple is not asked. Other Macs do not open it when it was downloaded. */
    notarize?: boolean;
  };
  windows?: {
    /** A part of the name of the certificate, or its thumbprint, where there are several. */
    certificate?: string;
    /** The address of a server that says when it was signed. */
    timestamp?: string;
    /** Another program that signs, and what it is told: `['sign-it', '{file}']`. For certificates that are not on this computer. */
    command?: readonly string[];
  };
};

/** The part `webview` of `okeru.config.ts`. What the command is told goes before it. */
export type WebviewConfig = Partial<PackOptions> & {
  /** For `okeru-webview installer`. */
  installer?: Omit<InstallerOptions, 'app' | 'outdir'> & { outdir?: string };
};
