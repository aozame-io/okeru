/** The texts of `../texts.ts`, checked. */
import { type InferOutput, optional, strictObject } from 'valibot';

import { localized } from '../../../core/src/model/localized';
import { text } from '../../../core/src/model/text';

const Said = optional(localized(text('Said', { min: 1, max: 2000 })));

export const InstallerTexts = strictObject({
  isOpen: Said,
  desktop: Said,
  wrongFolder: Said,
  forWhom: Said,
  forWhomMore: Said,
  onlyMe: Said,
  everyone: Said,
});
export type InstallerTexts = InferOutput<typeof InstallerTexts>;

/** Strict: a name that is not there would change nothing, and nobody would know why. */
export const Texts = strictObject({ installer: optional(InstallerTexts) });
