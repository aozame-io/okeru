/** The texts of `../texts.ts`, checked. */
import { type InferOutput, omit, optional, strictObject } from 'valibot';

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
export const Texts = strictObject({
  unsaved: Said,
  close: Said,
  cancel: Said,
  frozen: Said,
  wait: Said,
  reload: Said,
  crashed: Said,
  openAgain: Said,
  changed: Said,
  alreadyOpen: Said,
  recent: Said,
  working: Said,
  turnOn: Said,
  addApp: Said,
  quit: Said,
  undo: Said,
  redo: Said,
  cut: Said,
  copy: Said,
  paste: Said,
  selectAll: Said,
  find: Said,
  findNext: Said,
  findPrevious: Said,
  minimize: Said,
  fullscreen: Said,
  closeWindow: Said,
  hide: Said,
  edit: Said,
  window: Said,
  installer: optional(InstallerTexts),
});
/** Those that the window says. */
export const WindowTexts = omit(Texts, ['installer']);
export type WindowTexts = InferOutput<typeof WindowTexts>;
