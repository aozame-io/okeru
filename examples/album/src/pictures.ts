/** 写真をこの端末の IndexedDB に置く。サーバーには送らない */
export type Picture = { id: string; file: File };

const STORE = 'pictures';

const done = <T>(request: IDBRequest<T>): Promise<T> =>
  new Promise((resolve, reject) => {
    request.addEventListener('success', () => resolve(request.result));
    request.addEventListener('error', () => reject(request.error ?? new Error('IndexedDB')));
  });

async function store(mode: IDBTransactionMode): Promise<IDBObjectStore> {
  const opening = indexedDB.open('okeru-album', 1);
  opening.addEventListener('upgradeneeded', () => {
    opening.result.createObjectStore(STORE, { keyPath: 'id' });
  });
  const database = await done(opening);
  return database.transaction(STORE, mode).objectStore(STORE);
}

/** 新しいものから順に */
export async function all(): Promise<Picture[]> {
  const found = (await done((await store('readonly')).getAll())) as Picture[];
  return found.toReversed();
}

/** 名前を今の時刻で始めるので、足した順に並ぶ */
export async function add(files: readonly File[]): Promise<void> {
  const pictures = await store('readwrite');
  const now = Date.now();
  await Promise.all(
    files
      .filter(({ type }) => type.startsWith('image/'))
      .map((file, at) =>
        done(
          pictures.add({
            id: `${now}-${String(at).padStart(3, '0')}-${crypto.randomUUID()}`,
            file,
          }),
        ),
      ),
  );
}

export async function remove(id: string): Promise<void> {
  await done((await store('readwrite')).delete(id));
}
