import type { Command } from './commands';

/** The page in one window. What names a part of it (a CSS selector) waits for that part, for up to 10 seconds. */
export class Page {
  readonly #send: (name: Command['name'], given: readonly unknown[]) => Promise<unknown>;
  /** @internal */
  constructor(send: (name: Command['name'], given: readonly unknown[]) => Promise<unknown>) {
    this.#send = send;
  }
  async click(selector: string): Promise<void> {
    await this.#send('click', [selector]);
  }
  /** Writes into a field, or chooses in a `<select>`. */
  async fill(selector: string, text: string): Promise<void> {
    await this.#send('fill', [selector, text]);
  }
  /** A key such as `Enter` or `a`, where the page has its focus. */
  async press(key: string): Promise<void> {
    await this.#send('press', [key]);
  }
  /** What is written there, once it has `has` in it. */
  async text(selector: string, has = ''): Promise<string> {
    return String(await this.#send('text', [selector, has]));
  }
  /** What the person says to the next `confirm()` and `prompt()`. Without this they press Cancel. */
  async answer(...answers: readonly (boolean | string | null)[]): Promise<void> {
    await this.#send('answer', answers);
  }
  /** What `alert()`, `confirm()` and `prompt()` have said since the last time. */
  async said(): Promise<string[]> {
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- 同じ版の driver.ts が書いた
    return (await this.#send('said', [])) as string[];
  }
  /** Runs the function in the page. It sees only what it is given, and both ways go as JSON. */
  async evaluate<Given extends unknown[], Value>(
    task: (...given: Given) => Value,
    ...given: Given
  ): Promise<Awaited<Value>> {
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- 書き手の関数が返したもの
    return (await this.#send('evaluate', [String(task), ...given])) as Awaited<Value>;
  }
}
