import { ja, UiProvider } from '@najimu/ui/react';
import { startPwa } from '@okeru/okeru';
import { createRoot } from 'react-dom/client';

import { App } from './App';

import './style.css';

startPwa();

createRoot(document.querySelector('#root')!).render(
  <UiProvider
    locale="ja-JP"
    words={{ ja }}
    theme="system"
    tokens={{ accent: { light: '#4b3fa7', dark: '#b3a9ff' } }}
  >
    <App />
  </UiProvider>,
);
