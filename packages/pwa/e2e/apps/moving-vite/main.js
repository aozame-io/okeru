import { startPwa } from '@okeru/pwa';

document.querySelector('h1').textContent = OLD ? 'old' : 'new';
if (OLD) await fetch('/api/me');
else {
  startPwa({ worker: `/${WORKER}` });
  await import('./guide.js');
}
