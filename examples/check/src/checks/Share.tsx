import { DataList, Stack } from '@najimu/ui/hono';
import { onReceived, type Received } from '@okeru/okeru';
import { useEffect, useState } from 'hono/jsx/dom';

import { CheckCard } from '../CheckCard';
import { isApple } from '../device';
import { passed } from '../results';

type Shown = Pick<Received, 'title' | 'text' | 'url'> & {
  pictures: { name: string; src: string }[];
};

export function Share() {
  const [shown, setShown] = useState<Shown>();
  useEffect(
    () =>
      // 受け取れるようにするのはこれと、manifest.webmanifest の share_target だけ
      onReceived(({ title, text, url, files }) => {
        passed('share');
        setShown({
          title,
          text,
          url,
          pictures: files.map((file) => ({ name: file.name, src: URL.createObjectURL(file) })),
        });
      }),
    [],
  );
  return (
    <CheckCard
      check="share"
      unable={isApple ? 'iPhone のブラウザには、共有を受け取る仕組みがまだ無いよ。' : undefined}
      steps={[
        '先にこのアプリをインストールする',
        '写真のアプリや Chrome で「共有」を押す',
        '共有先の一覧から「チェック」を選ぶ',
      ]}
      success="このアプリが開いて、共有した写真や文字がここに出る"
    >
      {shown !== undefined && (
        <Stack>
          <DataList
            items={[
              { name: '題', value: shown.title || '無し' },
              { name: '文字', value: shown.text || '無し' },
              { name: 'リンク', value: shown.url || '無し' },
            ]}
          />
          {shown.pictures.map(({ name, src }) => (
            <img key={src} src={src} alt={name} />
          ))}
        </Stack>
      )}
    </CheckCard>
  );
}
