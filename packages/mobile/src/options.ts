/** What is said to `pack`, for whoever writes it. It is checked in `model/options.ts`. */
import type { Allow, Device } from './about';

export type PackOptions = {
  /** The folder with the built web app: `index.html` and `manifest.webmanifest` (or `manifest.json`) lie in it. */
  page: string;
  /** Written anew each time. A folder with other things in it is left alone, and is an error. */
  outdir: string;
  /**
   * What the app is called among all apps, such as `io.example.app`. It can never be changed once the app is in a store. For
   * Android, a `-` in it becomes a `_`, since Android knows none.
   */
  id: string;
  /** Such as `1.2.3`. People see it. */
  version?: string;
  /** The stores want a higher number for each upload. Left out, it is made of the version: `1.2.3` is 1002003. */
  build?: number;
  /** `iphone`, `ipad` and `android`. Left out, all of them. */
  devices?: readonly Device[];
  /** What the app uses, such as `{ camera: 'To show you to the others' }`: `camera`, `location` and `microphone`. iPhones show the text. It can be in many languages: `{ camera: { en: 'To take photos', ja: '写真を撮るため' } }`, where English is for all others. For Android alone, `true` is enough. */
  allow?: Allow;
  /** The path of an SVG, or of a square picture of 1024x1024, for the icon. Left out, the largest icon of the manifest. */
  icon?: string;
  /** The team at Apple that signs the app, such as `A1B2C3D4E5`. Left out, choose it in Xcode, each time anew. */
  team?: string;
};

/** The part `mobile` of `okeru.config.ts`. What the command is told goes before it. */
export type MobileConfig = Partial<PackOptions>;
