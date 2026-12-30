/** What an app and its parts are called, in every kind of app that okeru makes. */
import { array, check, type InferOutput, object, optional, pipe, record, regex } from 'valibot';

import { FilePath } from './names';
import { text } from './text';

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

/** Why the app uses something. Without one, the Mac says only what it is. */
export const Reason = text('Reason', { min: 0, max: 1000 });
/** Such as `ja` or `en-us`. */
export const Language = pipe(
  text('Language', { min: 2, max: 35 }),
  regex(
    /^[A-Za-z]{2,3}(?:-[\dA-Za-z]{2,8})*$/u,
    ({ input }) => `a language is written like ja or en-us, and not ${input}`,
  ),
);
export type Language = InferOutput<typeof Language>;

/** `page`: the one that gets such files, when it is not the first one. */
export const Kind = object({ type: MediaType, endings: array(FileEnding), page: optional(Place) });
export type Kind = InferOutput<typeof Kind>;

export const Links = object({ scheme: LinkScheme, page: Place });
export type Links = InferOutput<typeof Links>;

/** What something is called in other languages. */
export const Names = record(Language, AppName);
export type Names = InferOutput<typeof Names>;

export const Shortcut = object({ name: AppName, names: optional(Names), url: PageAddress });
export type Shortcut = InferOutput<typeof Shortcut>;
