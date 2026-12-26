import { ja, UiProvider } from '@najimu/ui/preact';
import { render } from 'preact';

import { App } from './App';

import './style.css';

render(
  <UiProvider
    locale="ja-JP"
    words={{ ja }}
    theme="system"
    tokens={{ accent: { light: '#1f5fa8', dark: '#8fc1ff' } }}
  >
    <App />
  </UiProvider>,
  document.querySelector('#root')!,
);
