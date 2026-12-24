import Link from 'next/link';

import { Status } from './pwa';
export default function P() {
  return (
    <main>
      <h1>next</h1>
      <Status />
      <Link href="/about">about</Link>
    </main>
  );
}
