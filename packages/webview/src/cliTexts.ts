/** What the command line says. */
import { version } from '../package.json';

export const HELP = `okeru-webview ${version}: makes a built web app an app that opens in a window of its own

  bunx @okeru/webview [folder] [--id <id>] [options]
  bunx @okeru/webview dev [folder] [--id <id>] [--allow <what>] [--connect <address>] [--site <address>]
                               [--service <type>]
  bunx @okeru/webview helper [folder]
  bunx @okeru/webview wasm
  bunx @okeru/webview installer [app] [--out <folder>] [--maker <name>] [--sign]
  bunx @okeru/webview installer [app] --store [--try]
  bunx @okeru/webview signing [file ...] [--github <owner/name>]
  bunx @okeru/webview update-key [--id <id>]

  All of it can be in okeru.config.ts or okeru.config.toml instead, in the folder this runs in.
  What is said here goes before it. https://aozame-io.github.io/okeru/webview/api/config

  <folder>         the built web app, with index.html in it. Left out, it is the one that the build of
                   Vite and others writes, such as dist
  --id <id>        what the app is called among all apps, such as io.example.app. Keep it the same:
                   what the app stores is found by it
  --icon <file>    an SVG, or a square picture of 512x512 or more (the icon in the manifest, or else
                   public/icon.svg, icon.png and so on)
  --out <folder>   where the app is written (native)
  --app-version <version>
                   such as 1.2.3 (the version in package.json)
  --allow <what>   what the app uses; the page gets nothing else. One of any-command, apps,
                   awake, badge, bluetooth, camera, clipboard, device, files, identity, idle, load,
                   location, login, microphone, network, notifications, paste, power, screen,
                   secrets, shortcuts, threads, top, transparent, tray and usb, and it can be said
                   again for more. Macs ask with your words:
                   --allow "camera=To show you to the others"
  --read <folder>  for --allow files: a folder that the page may read without the person choosing it,
                   such as documents or documents/Notes, or all. It can be said again for more
  --write <folder>
                   the same, to read and to write
  --connect <address>
                   where the page may connect to, with all that it loads: https://api.example.com,
                   https://*.example.com, all, or local for this computer and the network around it.
                   Without it, the page has only the files of the app. It can be said again for more
  --site <address> a site of others that opens in a window of the app instead of in the browser, such as
                   https://help.example.com. It gets nothing of the app. It can be said again for more
  --may-run <line> a command that the page may run, such as "ffprobe <file>", where any-command would
                   be too much. <file> stands for a file that the person has chosen, and * for one
                   argument that the page chooses. It can be said again
  --service <type> with --allow network: what the app looks for on the network, such as _ipp._tcp
                   for printers. It can be said again for more
  --command <name> what opens the app in a terminal, such as notes for: notes ./folder
                   The page puts it there with setCommand() when the person wants it
  --helper <path>  a program of your own that comes with the app, and the only one that the page can
                   run: the folder of a crate in Rust, which is built with the app, or a file that
                   is built already, in any language
  --click-through  on macOS, a click into a window behind another one is for the page, too. Else it only
                   brings the window to the front
  --error-log      writes down on the computer of the person what goes wrong in the app, in a file that the
                   page can show them with showErrorLog(). It is sent nowhere by itself
  --update <url>   the folder on a server where the app finds newer versions of itself, with https
  --public-key <key>
                   for --update: what update-key says
  --help, --version

  dev [folder]     while you make the app: runs the Vite of that folder (.) and shows its page in the
                   window of the app, where it changes as you write

  helper [folder]  builds the helper in Rust in that folder (\`helper\` in okeru.config.ts) and writes
                   its types, for an editor or a check of the types. Vite and \`dev\` do it, too

  wasm             builds the crates for the page (\`wasm\` in okeru.config.ts), and writes the modules
                   that it imports. The Vite plugin and \`dev\` do it by themselves

  installer <app>  makes of the app in that folder (native) what others install it with: a .dmg on
                   macOS, a -setup.exe on Windows (NSIS has to be there) and a .deb on Linux.
                   Written to --out (release)
  --choices        whoever installs the app can choose: only for oneself or for everyone, and on
                   Windows the folder. On macOS this makes a .pkg
  --license <file> the terms of the app, a text to agree to
  --welcome <file> a text that is shown first (not in a .dmg or .deb)
  --picture <file> a PNG to show: 164x314 at the side on Windows, 640x400 behind a .dmg
  --maker <name>   who makes the app, such as "Example <hello@example.com>" (the name of the app)

  --sign           signs the app and the installer, and on macOS has Apple notarize them, so that they
                   open on other computers
  --no-sign        leaves out what okeru.config.ts says of it

  --store          makes a package for the Microsoft Store instead (.msix), which signs it for you. What the
                   Store calls the app is in okeru.config.ts, as installer.store. Only on Windows
  --try            with --store: has this computer open the app as if it came from the Store

  signing          says what is still missing for --sign, and does what can be done for you. Run it
                   again after each step. On macOS it takes the files that Apple gives you:
                     signing developerID_application.cer
                     signing AuthKey_ABCDE12345.p8 --issuer <id>
  --issuer <id>    the Issuer ID of App Store Connect, for the .p8
  --github <owner/name>
                   puts all that --sign takes into the secrets of that repository, with gh

  update-key       makes the key that newer versions are signed with, once for each app, and says
                   what to write into okeru.config.ts. The installer is signed with it then

The app is for the system that this runs on: macOS (Apple silicon), Windows or Linux.`;

export const NO_ID =
  '--id is missing, and there is no `id` in okeru.config.ts or okeru.config.toml: what the app is called among all apps, such as io.example.app';

export const NO_STORE = `okeru.config.ts does not say what the Store calls the app. Reserve its name in Partner Center, and copy what is there under "Product identity":

  installer: {
    store: {
      name: '…',          // Package/Identity/Name
      publisher: 'CN=…',  // Package/Identity/Publisher
      publisherName: '…', // Package/Properties/PublisherDisplayName
    },
  },`;
