/** `@okeru/mobile/page`: for the page of an app. */

/** Which app the page is in: that for iPhone and iPad (`ios`) or that for Android. `undefined` in a browser. */
export function appSystem(): 'ios' | 'android' | undefined {
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- page.ts puts it there
  return (globalThis as { okeruApp?: 'ios' | 'android' }).okeruApp;
}
