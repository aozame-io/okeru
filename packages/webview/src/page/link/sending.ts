/** What goes to the helper: values, and the streams in them. */
import { GivenFile } from '../files';
import { GivenFolder } from '../folder';
import { numberOf } from '../given';
import { Room } from './flow';
import {
  type Bytes,
  encoder,
  errorOf,
  framed,
  type Head,
  isBytes,
  MARK,
  type Packed,
  type Part,
  PIECE,
  piecesOf,
  viewOf,
} from './frames';

/** Its turn is known at once: what is given after it comes there after it. `sent` fails when the window did not take it. */
export type Give = (frame: Bytes) => { turn: number; sent: Promise<unknown> };
/** `begin` begins the streams in it, right after the value itself was sent with this turn. */
export type Parcel = { packed: Packed; body: Uint8Array[]; begin: (turn: number) => Room[] };

/** For what fails where nobody waits for it: the window tells by itself when the helper is gone. */
export async function quietly(task: Promise<unknown> | undefined): Promise<void> {
  try {
    await task;
  } catch {
    // Said elsewhere
  }
}

export class Sending {
  #last = 0;
  readonly #goes = new Map<number, Room>();
  readonly #give: Give;
  constructor(give: Give) {
    this.#give = give;
  }
  next(): number {
    this.#last += 1;
    return this.#last;
  }
  say(head: Head, body: readonly Uint8Array[] = []): void {
    void quietly(this.#give(framed(head, body)).sent);
  }
  taken(id: number, bytes: number): void {
    this.#goes.get(id)?.taken(bytes);
  }
  close(id: number): void {
    this.#goes.get(id)?.close();
  }
  /** All that was told of up to this turn. */
  lose(until: number): void {
    this.#goes.forEach((room) => {
      if (room.turn <= until) room.close();
    });
  }
  pack(value: unknown): Parcel {
    const parts: Part[] = [];
    const body: Uint8Array[] = [];
    const begins: ((turn: number) => Room)[] = [];
    const streams = new Set<ReadableStream>();
    const place = (part: Part): object => {
      parts.push(part);
      return { [MARK]: parts.length - 1 };
    };
    const replace = (_: string, one: unknown): unknown => {
      // JSON would make nothing of it, which an `Option` takes without a word
      if (typeof one === 'number' && !Number.isFinite(one))
        throw new TypeError(`Rust gets only finite numbers, and not ${String(one)}`);
      if (typeof one !== 'object' || one === null) return one;
      if (isBytes(one)) {
        const bytes = viewOf(one);
        if (bytes.byteLength <= PIECE) {
          body.push(bytes);
          return place({ bytes: bytes.byteLength });
        }
        const id = this.next();
        // Now, for whoever gave them may write into them as soon as this is done
        const pieces = piecesOf(bytes);
        const frames = pieces.map((piece) => framed({ kind: 'data', id }, [piece]));
        begins.push((turn) => this.#stream(id, turn, frames));
        return place({ long: { stream: id, size: bytes.byteLength } });
      }
      if (one instanceof ReadableStream) {
        if (one.locked || streams.has(one))
          throw new TypeError('somebody else reads this stream already');
        streams.add(one);
        const id = this.next();
        begins.push((turn) => this.#pipe(id, turn, one));
        return place({ stream: id });
      }
      if (one instanceof Blob)
        throw new TypeError(
          'a Blob or a File goes as a stream: give `file.stream()`, or its bytes',
        );
      const isHandle =
        one instanceof GivenFile ||
        one instanceof GivenFolder ||
        // One that the window has not given, which `numberOf` refuses. Not every web view has them
        ('FileSystemHandle' in globalThis && one instanceof FileSystemHandle);
      return isHandle ? place({ file: numberOf(one) }) : one;
    };
    const json = encoder.encode(JSON.stringify(value ?? null, replace));
    return {
      packed: { json: json.byteLength, mark: MARK, parts },
      body: [json, ...body],
      begin: (turn) => begins.map((begin) => begin(turn)),
    };
  }
  /** Bytes that the function gets whole. */
  #stream(id: number, turn: number, frames: readonly Bytes[]): Room {
    const room = new Room(turn);
    this.#goes.set(id, room);
    const go = async (): Promise<void> => {
      // oxlint-disable-next-line no-restricted-syntax -- 相手が受け取るのを待ちながら、順に送る
      for (const frame of frames) {
        // oxlint-disable-next-line no-await-in-loop -- 同上
        if (!(await room.isWanted())) break;
        room.took(frame.byteLength);
        void quietly(this.#give(frame).sent);
      }
      this.#end(id);
    };
    void go();
    return room;
  }
  #pipe(id: number, turn: number, stream: ReadableStream<unknown>): Room {
    const reader = stream.getReader();
    const cancel = (why: unknown): void => void quietly(reader.cancel(why));
    const room = new Room(turn, () => cancel(new Error('the helper does not read it any more')));
    this.#goes.set(id, room);
    const send = (value: unknown): void => {
      if (isBytes(value)) {
        piecesOf(viewOf(value)).forEach((piece) => {
          room.took(piece.byteLength);
          this.say({ kind: 'data', id }, [piece]);
        });
        return;
      }
      const { packed, body, begin } = this.pack(value);
      room.took(body.reduce((sum, part) => sum + part.byteLength, 0));
      const { turn: own, sent } = this.#give(framed({ kind: 'data', id, packed }, body));
      void quietly(sent);
      begin(own);
    };
    const go = async (): Promise<void> => {
      try {
        // Not before there is room, so that nothing is read that nobody takes
        // oxlint-disable-next-line no-restricted-syntax, no-await-in-loop -- 終わりの分からないストリームを、順に送る
        while (await room.isWanted()) {
          // oxlint-disable-next-line no-await-in-loop -- 同上
          const { done, value } = await reader.read();
          if (done) break;
          send(value);
        }
        this.#end(id);
      } catch (error) {
        this.#end(id, errorOf(error));
        cancel(error);
      }
    };
    void go();
    return room;
  }
  #end(id: number, error?: string): void {
    this.say({ kind: 'end', id, ...(error === undefined ? {} : { error }) });
    this.#goes.delete(id);
  }
}
