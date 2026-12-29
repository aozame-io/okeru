import { AppLayout, Button, Empty, ErrorBox, Muted, Stack } from '@najimu/ui/react';
import { onReceived } from '@okeru/pwa';
import { useEffect, useRef, useState } from 'react';

import { add, all, remove, type Picture } from './pictures';

type Shown = Picture & { src: string };

export function App() {
  const [pictures, setPictures] = useState<Shown[]>();
  const [error, setError] = useState<string>();
  const input = useRef<HTMLInputElement>(null);

  const show = async (): Promise<void> => {
    const found = await all();
    setPictures(found.map((one) => ({ ...one, src: URL.createObjectURL(one.file) })));
  };
  const take = async (files: readonly File[]): Promise<void> => {
    await add(files);
    await show();
  };

  useEffect(() => {
    void show();
    // ほかのアプリから共有された写真も、このアプリで開いた写真のファイルも、ここに来る。
    // しまい終わるまで待たせるので、途中で失敗しても、次に開いたときにもう一度来る
    return onReceived(({ files }) => take(files));
  }, []);
  // 前の画像の分を片づける
  useEffect(() => () => pictures?.forEach(({ src }) => URL.revokeObjectURL(src)), [pictures]);

  const choose = async (files: FileList | null): Promise<void> => {
    try {
      setError(undefined);
      await take([...(files ?? [])]);
    } catch (reason) {
      setError(`残せなかったよ（${String(reason)}）`);
    }
  };

  return (
    <AppLayout
      title="アルバム"
      width="m"
      actions={
        <Button emphasis="strong" onClick={() => input.current?.click()}>
          写真を足す
        </Button>
      }
    >
      <Stack>
        <input
          ref={input}
          type="file"
          accept="image/*"
          multiple
          hidden
          onChange={({ currentTarget }) => {
            void choose(currentTarget.files);
          }}
        />
        {error !== undefined && <ErrorBox alert>{error}</ErrorBox>}
        {pictures?.length === 0 && (
          <Empty title="まだ写真が無いよ">
            Android では、アプリとして入れると、ほかのアプリの「共有」からも足せるよ。
          </Empty>
        )}
        <div className="grid">
          {pictures?.map(({ id, file, src }) => (
            <figure key={id}>
              <img src={src} alt={file.name} />
              <Button
                emphasis="quiet"
                onClick={async () => {
                  await remove(id);
                  await show();
                }}
              >
                消す
              </Button>
            </figure>
          ))}
        </div>
        <Muted>写真はこの端末の中だけに残るよ。</Muted>
      </Stack>
    </AppLayout>
  );
}
