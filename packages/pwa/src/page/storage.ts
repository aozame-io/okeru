export type StorageState = {
  /** Bytes the site takes, roughly: browsers blur it. Undefined where the browser does not say. */
  usage: number | undefined;
  /** Bytes the site may take. */
  quota: number | undefined;
  /** Whether the browser promised not to clear the data by itself. Undefined where it does not say. */
  persisted: boolean | undefined;
};

/** Away from https there is none, and older browsers lack some of it, though the types say otherwise. */
function manager(): Partial<StorageManager> {
  return typeof navigator !== 'undefined' && 'storage' in navigator ? navigator.storage : {};
}

/** The answer, or undefined where the browser fails to give one. */
async function answer<T>(asked: Promise<T> | undefined): Promise<T | undefined> {
  try {
    return await asked;
  } catch {
    return undefined;
  }
}

/** How much the site stores on this device, and whether it stays there. */
export async function storageState(): Promise<StorageState> {
  const storage = manager();
  const [size, persisted] = await Promise.all([
    answer(storage.estimate?.()),
    answer(storage.persisted?.()),
  ]);
  return { usage: size?.usage, quota: size?.quota, persisted };
}

/**
 * Asks the browser not to clear the site's data when the device is full. An installed app is asked for by startPwa()
 * already, but not in Firefox, which puts a question to the person. The answer is undefined where the browser has none.
 */
export function askPersist(): Promise<boolean | undefined> {
  return answer(manager().persist?.());
}
