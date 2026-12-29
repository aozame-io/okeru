import { ja, UiProvider } from '@najimu/ui/react';
import { createRoot } from 'react-dom/client';

import { App } from './App';

import './style.css';

createRoot(document.querySelector('#root')!).render(
  <UiProvider locale="ja-JP" words={{ ja }} theme="system">
    <App />
  </UiProvider>,
);
