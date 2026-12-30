/** The two ends of a stream: what has come of it, and how much of it may still go. */
import { ROOM } from './frames';

/** What has come of a stream, until somebody reads it. */
export class Arriving {
  readonly #waits: { value: unknown; size: number }[] = [];
  #end: { error?: Error | undefined } | undefined;
  #wake: ((value: undefined) => void) | undefined;
  push(value: unknown, size: number): void {
    this.#waits.push({ value, size });
    this.#wake?.(undefined);
  }
  end(error?: Error): void {
    this.#end ??= { error };
    this.#wake?.(undefined);
  }
  /** Now, whatever still waits. */
  stop(error: Error): void {
    this.#waits.length = 0;
    this.#end = { error };
    this.#wake?.(undefined);
  }
  /** Nothing at the end. */
  async next(): Promise<{ value: unknown; size: number } | undefined> {
    if (this.#waits.length === 0 && this.#end === undefined) {
      const { promise, resolve } = Promise.withResolvers<undefined>();
      this.#wake = resolve;
      await promise;
    }
    const next = this.#waits.shift();
    if (next === undefined && this.#end?.error !== undefined) throw this.#end.error;
    return next;
  }
}
/** A stream that is sent, and how much of it may still go. */
export class Room {
  /** With which it was told of. */
  readonly turn: number;
  readonly #onClose: () => void;
  #left = ROOM;
  #isOver = false;
  #wake: ((value: undefined) => void) | undefined;
  constructor(turn: number, onClose: () => void = () => undefined) {
    this.turn = turn;
    this.#onClose = onClose;
  }
  took(bytes: number): void {
    this.#left -= bytes;
  }
  taken(bytes: number): void {
    this.#left += bytes;
    this.#wake?.(undefined);
  }
  /** The other side wants no more of it. */
  close(): void {
    if (this.#isOver) return;
    this.#isOver = true;
    this.#wake?.(undefined);
    this.#onClose();
  }
  /** Whether anybody still wants it, as soon as there is room. */
  async isWanted(): Promise<boolean> {
    // oxlint-disable-next-line no-restricted-syntax -- 起こされても、まだ空いていないことがある
    while (!this.#isOver && this.#left <= 0) {
      const { promise, resolve } = Promise.withResolvers<undefined>();
      this.#wake = resolve;
      // oxlint-disable-next-line no-await-in-loop -- 空くのを待つ
      await promise;
    }
    return !this.#isOver;
  }
}
