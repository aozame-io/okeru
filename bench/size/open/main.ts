/** 開くまでの時刻を、渡されたファイルに書くだけの画面。権限は何も要らない */
type Handle = {
  createWritable: () => Promise<{
    write: (text: string) => Promise<void>;
    close: () => Promise<void>;
  }>;
};
declare const launchQueue: {
  setConsumer: (consumer: (launch: { files: readonly Handle[] }) => void) => void;
};
const script = Date.now();
const frame = (): Promise<number> =>
  new Promise((resolve) => {
    requestAnimationFrame(resolve);
  });
const given = new Promise<Handle>((resolve) => {
  launchQueue.setConsumer(({ files: [handle] }) => {
    if (handle !== undefined) resolve(handle);
  });
});
await frame();
await frame();
const painted = Date.now();
const into = await (await given).createWritable();
await into.write(JSON.stringify({ script, painted }));
await into.close();
