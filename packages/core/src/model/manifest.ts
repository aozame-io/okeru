/** The parts of a web app manifest that okeru reads. */
import { array, boolean, check, object, optional, picklist, pipe, record } from 'valibot';

import type { Manifest } from '../app/manifest';
import { Language } from './app';
import { either } from './either';
import { listOf, one, oneOrList, withParts } from './parts';
import { text } from './text';

const SITE = 'https://app.invalid';
/** A picture may be written into its address. */
const Address = pipe(
  text('Address', { min: 0, max: 5_000_000 }),
  check(
    (address) => URL.canParse(address, SITE),
    ({ input }) => `${input} is no address`,
  ),
);
/** Of a file in the folder. */
const PictureAddress = pipe(
  Address,
  check(
    (address) => {
      try {
        decodeURIComponent(new URL(address, SITE).pathname);
        return true;
      } catch {
        return false;
      }
    },
    ({ input }) => `${input} has a % that stands for nothing. Write %25 for a %`,
  ),
);
const Label = text('Label', { min: 0, max: 10_000 });
const Word = text('Word', { min: 1, max: 1000 });
const ByLanguage = record(
  Language,
  either(
    Label,
    object({
      value: Label,
      lang: optional(Language),
      dir: optional(picklist(['ltr', 'rtl', 'auto'])),
    }),
  ),
);
const Words = either(Word, array(Word));

const image = withParts(
  {
    src: one(PictureAddress),
    sizes: one(Label),
    type: one(Label),
    purpose: one(Label),
    form_factor: one(Word),
  },
  ['src'],
);
const field = withParts({ name: one(Word), accept: one(Words) }, ['name']);

export const manifest = withParts({
  name: one(Label),
  name_localized: one(ByLanguage),
  short_name: one(Label),
  short_name_localized: one(ByLanguage),
  start_url: one(Address),
  scope: one(Address),
  display: one(picklist(['standalone', 'fullscreen', 'minimal-ui', 'browser'])),
  display_override: one(array(Word)),
  background_color: one(Word),
  theme_color: one(Word),
  color_scheme_dark: withParts({ background_color: one(Word), theme_color: one(Word) }),
  prefer_related_applications: one(boolean()),
  icons: listOf(image),
  screenshots: listOf(image),
  shortcuts: listOf(
    withParts(
      {
        name: one(Label),
        name_localized: one(ByLanguage),
        url: one(Address),
        icons: listOf(image),
      },
      ['name', 'url'],
    ),
  ),
  share_target: withParts(
    {
      action: one(Address),
      method: one(Word),
      enctype: one(Word),
      params: withParts({
        title: one(Word),
        text: one(Word),
        url: one(Word),
        files: oneOrList(field),
      }),
    },
    ['action', 'params'],
  ),
  file_handlers: listOf(
    withParts({ action: one(Address), accept: one(record(Word, Words)) }, ['action', 'accept']),
  ),
  protocol_handlers: listOf(
    withParts({ protocol: one(Word), url: one(Address) }, ['protocol', 'url']),
  ),
  launch_handler: withParts({ client_mode: one(Words) }, ['client_mode']),
});

/** The manifest without what is wrong in it, and what that was. `undefined` for what is no object at all. */
export function manifestFrom(value: unknown): { manifest: Manifest | undefined; notes: string[] } {
  const notes: string[] = [];
  const [found] = manifest(value, [], notes);
  return {
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- what okeru reads of it was checked above. Words that only a newer browser knows stay
    manifest: found as Manifest | undefined,
    notes,
  };
}
