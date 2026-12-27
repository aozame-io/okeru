/** What the page of the sample does with the file that it was opened with. */
type Writable = {
  write: (part: string | ArrayBuffer) => Promise<void>;
  seek: (position: number) => Promise<void>;
  truncate: (size: number) => Promise<void>;
  close: () => Promise<void>;
};
export type Handle = {
  readonly name: string;
  getFile: () => Promise<File>;
  createWritable: (options?: { keepExistingData: boolean }) => Promise<Writable>;
  isSameEntry: (other: Handle) => Promise<boolean>;
};

export async function write(handle: Handle, text: string): Promise<void> {
  const into = await handle.createWritable();
  await into.write(text);
  await into.close();
}
