/** What an app and its parts are called. */
import { check, type InferOutput, picklist, pipe, regex } from 'valibot';

import { amount, text } from '../../../pwa/src/model/text';
import { ALLOWABLE, DEVICES } from '../about';

export { AppId } from '../../../webview/src/model/names';

/** Android knows no `-` in it, and Apple no `_`. */
export const AndroidId = pipe(
  text('AndroidId', { min: 3, max: 200 }),
  regex(
    /^[A-Za-z]\w*(?:\.[A-Za-z]\w*)+$/u,
    ({ input }) =>
      `for Android, every part of the id has to begin with a letter, and not as in ${input}`,
  ),
);
export type AndroidId = InferOutput<typeof AndroidId>;

/** Three numbers. The stores take nothing else, and Android wants one number of them all. */
export const StoreVersion = pipe(
  text('StoreVersion', { min: 1, max: 100 }),
  regex(
    /^\d{1,4}(?:\.\d{1,3}){0,2}(?:[-+][\d.A-Za-z+-]+)?$/u,
    ({ input }) => `the stores do not take the version ${input}. Take one such as 1.2.3`,
  ),
);
export type StoreVersion = InferOutput<typeof StoreVersion>;

/** Google Play takes none that is higher. */
export const Build = amount('Build', { min: 1, max: 2_100_000_000, whole: true });
export type Build = InferOutput<typeof Build>;

export const Team = pipe(
  text('Team', { min: 10, max: 10 }),
  regex(/^[\dA-Z]+$/u, ({ input }) => `${input} is no team of Apple, such as A1B2C3D4E5`),
);
export type Team = InferOutput<typeof Team>;

/** A language, such as `ja` or `en-US`. */
export const Language = pipe(
  text('Language', { min: 2, max: 35 }),
  regex(/^[A-Za-z]{2,3}(?:-[\dA-Za-z]{2,8})*$/u, 'it is no language, such as ja'),
);
export type Language = InferOutput<typeof Language>;

export const What = picklist(ALLOWABLE);
export const DeviceName = picklist(DEVICES);

/** A simulator, an emulator or a phone, as its tools call it. */
export const Target = pipe(
  text('Target', { min: 1, max: 300 }),
  check((name) => !name.startsWith('-'), 'it is no device'),
);
export type Target = InferOutput<typeof Target>;
