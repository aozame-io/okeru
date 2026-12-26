import { ja, Toasts, UiProvider, type Theme } from '@najimu/ui/hono';
import { render } from 'hono/jsx/dom';

import { App } from './App';

import './style.css';

const THEME = 'okeru-budget:theme';

render(
  <UiProvider
    locale="ja-JP"
    words={{ ja }}
    theme={(localStorage.getItem(THEME) as Theme | null) ?? 'system'}
    onChange={({ theme }) => localStorage.setItem(THEME, theme)}
    tokens={{ accent: { light: '#0f6b4f', dark: '#6fd6b3' } }}
  >
    <Toasts>
      <App />
    </Toasts>
  </UiProvider>,
  document.querySelector('#root')!,
);
