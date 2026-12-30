/** What is the same in every app. */
import type { Why } from '../../core/src/languages';

/** What the apps are made for. */
export const DEVICES = ['iphone', 'ipad', 'android'] as const;
export type Device = (typeof DEVICES)[number];

/** What an app can say that it uses. The page gets nothing else. */
export const ALLOWABLE = ['camera', 'location', 'microphone'] as const;
type Allowable = (typeof ALLOWABLE)[number];
/** Why the app uses what it uses, in the words of its maker. */
export type Allow = Readonly<Partial<Record<Allowable, Why>>>;

/** What the kinds of files are called. Both systems know only some of them. */
export const TYPES = {
  avif: 'image/avif',
  css: 'text/css',
  gif: 'image/gif',
  htm: 'text/html',
  html: 'text/html',
  ico: 'image/x-icon',
  jpeg: 'image/jpeg',
  jpg: 'image/jpeg',
  js: 'text/javascript',
  json: 'application/json',
  m4a: 'audio/mp4',
  map: 'application/json',
  mjs: 'text/javascript',
  mov: 'video/quicktime',
  mp3: 'audio/mpeg',
  mp4: 'video/mp4',
  ogg: 'audio/ogg',
  otf: 'font/otf',
  pdf: 'application/pdf',
  png: 'image/png',
  svg: 'image/svg+xml',
  ttf: 'font/ttf',
  txt: 'text/plain',
  wasm: 'application/wasm',
  wav: 'audio/wav',
  webm: 'video/webm',
  webmanifest: 'application/manifest+json',
  webp: 'image/webp',
  woff: 'font/woff',
  woff2: 'font/woff2',
  xml: 'text/xml',
} as const;
