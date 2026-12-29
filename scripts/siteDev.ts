/** ガイドのサイトを手元で開く */
import { serveSite } from '../site/build';

const url = await serveSite();
console.warn(url.href);
