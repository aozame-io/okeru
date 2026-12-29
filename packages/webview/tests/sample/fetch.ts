/** The page of `../fetch.ts`: what an app imports, where the test can call it. */
import { appFetch } from '../../src/inPage';

Object.assign(globalThis, { appFetch });
