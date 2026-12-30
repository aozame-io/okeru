/** `writeFile()` with a stream. */
import { deleteForever, listFolder, readText, writeFile } from '../../src/files';

/** The name of what went wrong. */
export async function wrong(task: () => Promise<unknown>): Promise<string> {
  try {
    await task();
    return 'nothing';
  } catch (error) {
    return error instanceof Error ? error.name : String(error);
  }
}

/** Bit by bit: until the end the file is as it was, and nothing is left beside it. */
export async function inPieces(at: (name: string) => string): Promise<object> {
  const file = at('work/pieces.txt');
  const first = await writeFile(file, 'before');
  const during: string[] = [];
  const say = (last: () => void): ReadableStream<string> => {
    let count = 0;
    return new ReadableStream({
      async pull(into) {
        count += 1;
        during.push(await readText(file));
        if (count > 3) last();
        if (count > 3) into.close();
        else into.enqueue(`${String(count)}か`);
      },
    });
  };
  const second = await writeFile(
    file,
    say(() => undefined),
    { unlessChangedSince: first },
  );
  const text = await readText(file);
  const broken = await wrong(() =>
    writeFile(
      file,
      say(() => {
        throw new RangeError('no more');
      }),
    ),
  );
  const late = await wrong(() =>
    writeFile(
      file,
      say(() => undefined),
      { unlessChangedSince: second - 1 },
    ),
  );
  const kept = await readText(file);
  await writeFile(
    file,
    say(() => undefined),
    { append: true },
  );
  const added = await readText(file);
  const look = await wrong(() =>
    writeFile(
      at('look/a.txt'),
      say(() => undefined),
    ),
  );
  const left = await listFolder(at('work'), { skip: ['many'] });
  await deleteForever(file);
  return {
    text,
    during: [...new Set(during.slice(0, 4))],
    broken,
    late,
    kept,
    added,
    look,
    left: left.filter(({ name }) => name.endsWith('.part')).length,
  };
}
