import { ja, UiProvider } from '@najimu/ui/hono';
import { render } from 'hono/jsx/dom';

import { App } from './App';

import './style.css';

render(
  <UiProvider
    locale="ja-JP"
    words={{ ja }}
    theme="system"
    tokens={{ accent: { light: '#0b7a75', dark: '#5fd3cb' } }}
  >
    <App />
  </UiProvider>,
  document.querySelector('#root')!,
);
