/** Tells of a language that okeru does not know itself and that lacks some of its texts: a question would have buttons in another one. */
import { bestOf, type Localized } from '../../core/src/languages';
import { languagesOf } from '../../core/src/model/localized';
import { tell } from './model/options';
import type { WebviewTexts } from './texts';

/** Those of okeru (`host/src/app/texts/`). */
const KNOWN = ['en', 'ja', 'zh-Hans', 'zh-Hant'];
type Name = Exclude<keyof WebviewTexts, 'installer'>;
/** What is shown together. `close` is in two of them, so by itself it does not say which one is meant. */
const TOGETHER: readonly (readonly Name[])[] = [
  ['unsaved', 'close', 'cancel'],
  ['frozen', 'wait', 'reload'],
  ['crashed', 'openAgain', 'close'],
];

export function tellOfMissing(texts: Readonly<Partial<Record<Name, Localized | undefined>>>): void {
  const has = (name: Name, language: string): boolean => {
    const text = texts[name];
    return typeof text === 'string' || bestOf(Object.keys(text ?? {}), language) !== undefined;
  };
  const others = languagesOf(...Object.values(texts).filter((text) => text !== undefined)).filter(
    (tag) => bestOf(KNOWN, tag) === undefined,
  );
  others.forEach((tag) => {
    const missing = TOGETHER.filter((names) =>
      names.some((name) => name !== 'close' && has(name, tag)),
    ).flatMap((names) => names.filter((name) => !has(name, tag)));
    if (missing.length > 0)
      tell(
        `\`texts\` has no ${[...new Set(missing)].join(', ')} for ${tag}, so these are in English beside those that are not`,
      );
  });
}
