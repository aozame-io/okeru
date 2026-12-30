import { write, type Handle } from './file';

/** Sends files to a server elsewhere, as every web app does (../upload.ts has the server, and moves the mouse). */
export async function upload(handle: Handle): Promise<void> {
  const given = await handle.getFile();
  const server = await given.text();
  const done: Record<string, unknown> = {};
  const send = async (files: Iterable<File>): Promise<unknown> => {
    const form = new FormData();
    form.append('note', 'よろしく');
    [...files].forEach((file) => form.append('files', file));
    const answer = await fetch(server, { method: 'POST', body: form });
    return answer.json();
  };
  const step = async (name: string, task: () => Promise<unknown>): Promise<void> => {
    await write(handle, JSON.stringify({ ...done, next: name }));
    done[name] = await task();
  };
  /** Tells at once that the files are here, so that nobody brings them again. */
  const taken = async <T>(name: string, files: Promise<T>): Promise<T> => {
    const all = await files;
    await write(handle, JSON.stringify({ ...done, next: `after ${name}` }));
    return all;
  };
  const input = document.createElement('input');
  input.type = 'file';
  document.body.append(input);
  /** The window of the system opens only when a person asked for it. */
  const choose = async (): Promise<FileList> => {
    input.value = '';
    const { promise, resolve } = Promise.withResolvers<FileList>();
    input.addEventListener(
      'change',
      () => {
        if (input.files !== null) resolve(input.files);
      },
      { once: true },
    );
    addEventListener('keydown', () => input.click(), { once: true });
    return promise;
  };
  await step('one', async () => send(await choose()));
  input.multiple = true;
  await step('several', async () => send(await choose()));
  const zone = document.createElement('div');
  zone.style.cssText = 'position: fixed; inset: 0 50% 0 0; background: #cde';
  document.body.append(zone);
  /** What the zone knows while the files are still over it. */
  let known: unknown;
  await step('zone', async () => {
    const { promise, resolve } = Promise.withResolvers<File[]>();
    zone.addEventListener('dragover', (event) => {
      event.preventDefault();
      known = event.dataTransfer?.types.includes('Files');
    });
    zone.addEventListener(
      'drop',
      (event) => {
        event.preventDefault();
        resolve([...(event.dataTransfer?.files ?? [])]);
      },
      { once: true },
    );
    return [known, await send(await taken('zone', promise)), known];
  });
  // On the button of the browser itself, which needs no code
  input.style.cssText = 'position: fixed; inset: 0 0 0 50%; background: #edc';
  await step('field', async () => {
    const { promise, resolve } = Promise.withResolvers<FileList | null>();
    input.addEventListener('change', () => resolve(input.files), { once: true });
    return send((await taken('field', promise)) ?? []);
  });
  // With how far it has come, which `fetch` does not tell
  await step('large', async () => {
    const { promise, resolve, reject } = Promise.withResolvers<unknown>();
    const request = new XMLHttpRequest();
    let told = 0;
    request.upload.addEventListener('progress', () => {
      told += 1;
    });
    request.addEventListener('load', () => resolve(JSON.parse(request.responseText)));
    request.addEventListener('error', () => reject(new Error('it was not sent')));
    request.open('POST', server);
    const form = new FormData();
    form.append('files', new File([new Uint8Array(32 * 1024 * 1024).fill(7)], 'large.bin'));
    request.send(form);
    return [await promise, told > 0];
  });
  await write(handle, JSON.stringify({ ...done, next: 'end' }));
}
