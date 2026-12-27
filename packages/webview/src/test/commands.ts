/** What a test and the page (`driver.ts`) tell each other. */
export type Command = {
  readonly number: number;
  readonly name: 'answer' | 'click' | 'evaluate' | 'fill' | 'press' | 'said' | 'text';
  readonly given: readonly unknown[];
};
export type Outcome = { readonly value?: unknown; readonly error?: string };
