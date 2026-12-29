import { readFile, stat, writeFile } from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { basename } from 'node:path';
import { buffer } from 'node:stream/consumers';

import { Choose, heardIn } from '../model/heard';

/**
 * The files that the test has chosen, as the window would give them (`host/src/files.rs`). Their numbers are below zero, where the window
 * has none.
 */
export class Chosen {
  /** For each dialog that comes. */
  readonly next: string[][] = [];
  readonly #files: string[] = [];
  async answer(
    [what, name = '']: readonly string[],
    request: IncomingMessage,
    response: ServerResponse,
  ): Promise<void> {
    if (what === 'choose') {
      const { several } = await heardIn(Choose, request);
      const paths = this.next.shift() ?? [];
      const given = (several ? paths : paths.slice(0, 1)).map((path) => {
        if (!this.#files.includes(path)) this.#files.push(path);
        return { number: -1 - this.#files.indexOf(path), name: basename(path) };
      });
      response.end(JSON.stringify(given));
      return;
    }
    const path = this.#files[-1 - Number(name)];
    if (path === undefined) {
      response.writeHead(404).end();
      return;
    }
    if (what === 'write') {
      await writeFile(path, await buffer(request));
      response.end();
      return;
    }
    try {
      const [bytes, { mtimeMs }] = await Promise.all([readFile(path), stat(path)]);
      response.setHeader('x-written', String(Math.floor(mtimeMs)));
      response.end(bytes);
    } catch {
      response.writeHead(404).end();
    }
  }
}
