import { createRoot } from 'react-dom/client';
import { createBrowserRouter } from 'react-router';
import { RouterProvider } from 'react-router/dom';

import { Home } from './home';

const router = createBrowserRouter([
  { path: '/', Component: Home },
  { path: '/about', lazy: async () => ({ Component: (await import('./about')).About }) },
]);
createRoot(document.getElementById('root')!).render(<RouterProvider router={router} />);
