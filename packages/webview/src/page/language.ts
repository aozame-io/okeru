/** What the window says itself goes on in the language of the page (`host/src/window/language.rs`). */
import { ask } from './ask';

async function tell(): Promise<void> {
  try {
    await ask('language', document.documentElement.lang);
  } catch {
    // The window goes on in the language of before
  }
}

/**
 * Only once the page sets it. The one that `index.html` begins with is often that of a template, and then the window would leave the
 * language of the person for it.
 */
export function listenForLanguage(): void {
  new MutationObserver((changes) => {
    if (changes.some(({ target }) => target === document.documentElement)) void tell();
  }).observe(document, { attributes: true, attributeFilter: ['lang'], subtree: true });
}
