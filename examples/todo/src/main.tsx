import { ja, Toasts, UiProvider } from '@najimu/ui/react';
import { createRoot } from 'react-dom/client';

import { App } from './App';

import './style.css';

createRoot(document.querySelector('#root')!).render(
  <UiProvider
    locale="ja-JP"
    words={{ ja }}
    theme="system"
    tokens={{ accent: { light: '#b0421a', dark: '#ffab8a' } }}
  >
    <Toasts>
      <App />
    </Toasts>
  </UiProvider>,
);
