/** For the pages that start the worker with a file of okeru, which has this in front (see build/mocks.ts). */
import { relay } from './relay';

if ('serviceWorker' in navigator) relay();
