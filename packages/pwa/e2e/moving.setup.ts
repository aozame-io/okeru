/** 乗り換えの試験のアプリをビルドする。どのブラウザの試験より先に、1 回だけ動く */
import { test } from '@playwright/test';

import { buildApp } from './apps';
import { fromNext, fromVite } from './moving';

[...fromVite, fromNext]
  .flatMap(({ old, now }) => [old, now])
  .forEach((app) => {
    test(`${app.name} をビルドする`, async () => {
      await buildApp(app);
    });
  });
