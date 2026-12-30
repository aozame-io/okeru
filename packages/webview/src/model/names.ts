/** What an app and its parts are called. The window reads the same names again, as `host/src/about.rs` has them. */
import {
  array,
  check,
  type InferOutput,
  minLength,
  object,
  picklist,
  pipe,
  regex,
  transform,
  unknown,
} from 'valibot';

import { FilePath } from '../../../pwa/src/model/names';
import { amount, text } from '../../../pwa/src/model/text';
import { ALLOWABLE, PLACES } from '../about';

/** What the app is called among all apps. What it stores is found by it. */
export const AppId = pipe(
  text('AppId', { min: 3, max: 200 }),
  regex(
    /^[\dA-Za-z-]+(?:\.[\dA-Za-z-]+)+$/u,
    ({ input }) => `the id is to be like io.example.app, and not ${input}`,
  ),
);
export type AppId = InferOutput<typeof AppId>;

/** What people call it. */
export const AppName = text('AppName', { min: 1, max: 1000 });
export type AppName = InferOutput<typeof AppName>;

/** What the file of the program is called, without `.exe`. No system takes a file whose name has more than 255 bytes. */
export const ProgramName = pipe(
  text('ProgramName', { min: 1, max: 1000 }),
  regex(/^[\p{L}\p{N}-]+$/u, ({ input }) => `${input} is no name for a program`),
  check(
    (name) => Buffer.byteLength(name) <= 200,
    ({ input }) =>
      `${input} is too long for the name of a file. Give the manifest a shorter short_name`,
  ),
);
export type ProgramName = InferOutput<typeof ProgramName>;

/** What opens the app in a terminal: `notes .`. The window reads the same (`host/src/names.rs`). */
export const CommandName = pipe(
  text('CommandName', { min: 1, max: 50 }),
  regex(
    /^[\da-z][\da-z-]*$/u,
    ({ input }) => `${input} is no name for a command. Take one such as notes`,
  ),
);
export type CommandName = InferOutput<typeof CommandName>;

/** A package for Debian takes no other, and every file that is handed out has it in its name. */
export const Version = pipe(
  text('Version', { min: 1, max: 100 }),
  regex(
    /^\d[\d.+~A-Za-z-]*$/u,
    ({ input }) => `an app cannot have the version ${input}. Take one such as 1.2.3`,
  ),
);
export type Version = InferOutput<typeof Version>;

/** `package.json`, of which only the version is looked at. pack() says what is wrong with one that no app can have. */
export const PackageVersion = object({ version: text('WrittenVersion', { min: 1, max: 1000 }) });

/** A kind of files, such as `text/plain`. */
export const MediaType = pipe(
  text('MediaType', { min: 3, max: 255 }),
  regex(
    /^[\w!#$&^.+*-]+\/[\w!#$&^.+*-]+$/u,
    ({ input }) => `${input} is no kind of files, such as text/plain`,
  ),
);
/** How the names of such files end, without the dot. */
export const FileEnding = pipe(
  text('FileEnding', { min: 1, max: 100 }),
  regex(
    /^[^\s.\\/:*?"<>|\p{Cc}][^\s\\/:*?"<>|\p{Cc}]*$/u,
    ({ input }) => `no file can end in ${input}. Write one such as .txt`,
  ),
);

/** A file in the folder of the web app, and none beside that folder. */
export const PagePath = pipe(
  FilePath,
  check((path) => !path.split(/[/\\]/u).includes('..'), 'it leads out of the folder of the app'),
);
export type PagePath = InferOutput<typeof PagePath>;

export const Place = pipe(text('Place', { min: 1, max: 10_000 }), regex(/^\//u));
/** Where a page of the app is, from the first one on: `/open`. It has `%s` where a link goes. */
export type Place = InferOutput<typeof Place>;

/** Of the system, of browsers, and of kinds of apps of which there are many. An app is not to take them away from the others. */
const COMMON =
  /^(?:about|app|blob|data|file|ftps?|geo|https?|im|ircs?|javascript|magnet|mailto|matrix|mms|news|nntp|sftp|sips?|sms(?:to)?|ssh|tel|urn|webcal|xmpp|(?:view-source|chrome|edge|ms|microsoft|x-apple)(?:-.*)?)$/u;
/** What the links of the app begin with. With one letter, it would be a drive of Windows. */
export const LinkScheme = pipe(
  text('LinkScheme', { min: 2, max: 100 }),
  regex(
    /^[a-z][\d+.a-z-]+$/u,
    ({ input }) => `no link can begin with ${input}. Write one such as notes or web+notes`,
  ),
  check(
    (scheme) => !COMMON.test(scheme),
    ({ input }) => `${input} is not only of this app. Take one such as notes or web+notes`,
  ),
);

/** A page of the app, from its root. It is written into a command, so there are no spaces and no quotes in it: an address has `%20`. */
export const PageAddress = pipe(
  text('PageAddress', { min: 1, max: 2000 }),
  regex(/^\/[^\s"'`\\]*$/u, ({ input }) => `${input} is no page of the app, such as /new`),
);

/** How much of a colour there is. */
export const Shade = amount('Shade', { min: 0, max: 255, whole: true });

/** A kind of things that say on the network that they are there, such as `_ipp._tcp` for printers (RFC 6763). */
export const ServiceType = pipe(
  text('ServiceType', { min: 1, max: 21 }),
  regex(
    /^_(?=[\da-z-]*[a-z])[\da-z](?:-?[\da-z]){0,14}\._(?:tcp|udp)$/u,
    ({ input }) => `a service is called like _ipp._tcp, and not ${input}`,
  ),
);

/** Where a server on this computer listens. */
export const Port = amount('Port', { min: 1, max: 65_535, whole: true });
export type Port = InferOutput<typeof Port>;

const isWebRule = (rule: string): boolean => {
  const { host, star = '' } =
    /^https?:\/\/(?<star>\*\.|\*(?=:|$))?(?<host>[^\s/?#@\\*:]*|\[[\d:.A-Fa-f]+\])(?::(?:\*|\d{1,5}))?$/u.exec(
      rule,
    )?.groups ?? {};
  if (host === undefined || (host === '') !== (star === '*')) return false;
  // The window reads it by the same rules
  const url = rule
    .replace(/^(?<start>https?:\/\/)\*\.?/u, star === '*' ? '$<start>a' : '$<start>')
    .replace(/:\*$/u, '');
  if (!URL.canParse(url)) return false;
  // One word would be all that ends in .com
  return star !== '*.' || (host.includes('.') && !/^[\d.]+$|^\[/u.test(new URL(url).hostname));
};
/** `例え.jp` is `xn--r8jz45g.jp` to servers and to the page. The window is without the big table for that. */
const inLetters = (rule: string): string =>
  rule.replace(
    /(?<=\/\/(?:\*\.)?)[^:*]*[^\s!-~][^:*]*/u,
    (host) => new URL(`http://${host}`).hostname,
  );
/** A site that opens in a window of the app. */
export const SiteRule = pipe(
  text('WrittenSite', { min: 1, max: 1000 }),
  check(
    (rule) => isWebRule(rule),
    ({ input }) =>
      `it is ${input}. Write an address without a path, such as https://help.example.com or https://*.example.com`,
  ),
  transform((rule) => inLetters(rule)),
  text('SiteRule', { min: 1, max: 1000 }),
);
/** Where the page may connect to, by itself or by way of the window. `host/src/connect.rs` has the same rule. */
export const ConnectRule = pipe(
  text('WrittenRule', { min: 1, max: 1000 }),
  check(
    (rule) => rule === 'local' || rule === 'all' || isWebRule(rule),
    ({ input }) =>
      `it is ${input}. Write an address without a path, such as https://api.example.com, https://*.example.com or https://*, or local, or all`,
  ),
  transform((rule) => inLetters(rule)),
  text('ConnectRule', { min: 1, max: 1000 }),
);
export type ConnectRule = InferOutput<typeof ConnectRule>;
export const ConnectRules = pipe(
  array(ConnectRule),
  check(
    (rules) =>
      rules.some((rule) => rule === 'local') ||
      !rules.some((rule) => /^http:\/\/\*(?::|$)/u.test(rule)),
    'http://* can lead to what is on this computer and on the network at home, so it takes local as well. Or write https://*',
  ),
);

export const What = picklist(ALLOWABLE);
/** Which Macs an app is for. It was an option until 0.1.0, so some still say it. */
export const Mac = pipe(
  unknown(),
  check(
    (kind) => kind === 'arm64',
    'an app runs only on Macs with Apple silicon now. Leave out `mac`, or stay with version 0.1.0 of okeru for Macs with Intel',
  ),
);

/** A folder that the app may use: `all`, one of `PLACES` or a folder in it, or a whole path. */
export const FolderName = pipe(
  text('FolderName', { min: 1, max: 4000 }),
  regex(
    new RegExp(String.raw`^(?:all$|(?:${PLACES.join('|')})(?:/|$)|/|[A-Za-z]:[/\\]|\\\\)`, 'u'),
    ({ input }) =>
      `${input} is no folder that an app can have. Write all, ${PLACES.join(', ')}, a folder in one of them such as documents/Notes, or a whole path`,
  ),
  check((name) => !name.split(/[/\\]/u).includes('..'), 'it cannot have .. in it'),
);

/** Why the app uses something. Without one, the Mac says only what it is. */
export const Reason = text('Reason', { min: 0, max: 1000 });
/** `Example <hello@example.com>` */
export const Maker = text('Maker', { min: 1, max: 1000 });
export type Maker = InferOutput<typeof Maker>;

/** What the Microsoft Store calls the app: `12345Example.Notes`. */
export const StoreName = pipe(
  text('StoreName', { min: 3, max: 50 }),
  regex(
    /^[\dA-Za-z.-]+$/u,
    ({ input }) =>
      `it is Package/Identity/Name in Partner Center, such as 12345Example.Notes, and not ${input}`,
  ),
);
export type StoreName = InferOutput<typeof StoreName>;
/** What it calls whoever makes the app. */
export const StorePublisher = pipe(
  text('StorePublisher', { min: 4, max: 8192 }),
  regex(
    /^CN=./u,
    ({ input }) =>
      `it is Package/Identity/Publisher in Partner Center, which begins with CN=, and not ${input}`,
  ),
);
export type StorePublisher = InferOutput<typeof StorePublisher>;
export const StorePublisherName = text('StorePublisherName', { min: 1, max: 256 });
export type StorePublisherName = InferOutput<typeof StorePublisherName>;
/** Such as `ja` or `en-us`. */
export const Language = pipe(
  text('Language', { min: 2, max: 35 }),
  regex(
    /^[A-Za-z]{2,3}(?:-[\dA-Za-z]{2,8})*$/u,
    ({ input }) => `a language is written like ja or en-us, and not ${input}`,
  ),
);
export type Language = InferOutput<typeof Language>;

/** As Apple writes it behind the name of a certificate. */
export const TeamId = pipe(
  text('TeamId', { min: 1, max: 100 }),
  regex(/^[\dA-Z]{10}$/u, ({ input }) => `a team is called like ABCDE12345, and not ${input}`),
);
export type TeamId = InferOutput<typeof TeamId>;
/** What `notarytool` keeps a key under. */
export const ProfileName = pipe(
  text('ProfileName', { min: 1, max: 200 }),
  regex(/^[^-]/u, 'it cannot begin with a -'),
);
export type ProfileName = InferOutput<typeof ProfileName>;
/** A part of the name of a certificate, or its thumbprint. */
export const CertificateName = text('CertificateName', { min: 1, max: 1000 });
export type CertificateName = InferOutput<typeof CertificateName>;
export const TimestampAddress = pipe(
  text('TimestampAddress', { min: 1, max: 2000 }),
  regex(/^https?:\/\/\S+$/u, 'it has to begin with http:// or https://'),
);
export type TimestampAddress = InferOutput<typeof TimestampAddress>;
export const CommandPart = text('CommandPart', { min: 1, max: 8000 });
/** A program and all that it is told, as the page may run it. */
export const Command = pipe(array(CommandPart), minLength(1));
