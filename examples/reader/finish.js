/**
 * ビルドの仕上げ。`okeru` のコマンドだけでも動くが、そのままだと全部のページを最初に取っておく。
 * ここではページがたくさんあるサイトのつもりで、レシピは見たものだけを残す。
 */
import { finish } from '@okeru/okeru/finish';

const { warnings } = await finish('dist', {
  base: process.env.BASE ?? '/',
  // 最初には取らず、
  leaveOut: (path) => path.startsWith('recipes/'),
  // 見たら残す
  visited: ['/recipes/*'],
  // まだ見ていないページの代わりに出す
  offline: 'offline.html',
});
for (const warning of warnings) console.warn(warning);
