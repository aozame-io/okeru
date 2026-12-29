'use client';
import { startPwa } from '@okeru/pwa';
import { useEffect } from 'react';

export default function Pwa() {
  useEffect(() => {
    if (process.env.OLD) void fetch('/api/me');
    else {
      startPwa();
      void import('./guide.js');
    }
  }, []);
  return null;
}
