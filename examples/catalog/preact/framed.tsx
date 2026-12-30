import { ja, Toasts, UiProvider } from '@najimu/ui/preact';
import type { Decorator } from '@soroe/soroe';
import { useDarkMode } from '@soroe/soroe/addons/dark-mode';

/** アプリの main.tsx と同じ包み。色はアプリごとに違うので、見本のファイルが渡す */
export const framed =
  (accent: { light: string; dark: string }): Decorator<unknown> =>
  (Story) => {
    const theme = useDarkMode() ? 'dark' : 'light';
    return (
      <UiProvider key={theme} locale="ja-JP" words={{ ja }} theme={theme} tokens={{ accent }}>
        <Toasts>
          <Story />
        </Toasts>
      </UiProvider>
    );
  };
