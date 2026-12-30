import { index, route } from '@react-router/dev/routes';

export default [
  index('routes/home.tsx'),
  route('about', 'routes/about.tsx'),
  // サーバーを使わない形では、loader のあるページを、ビルドで書き出すときだけ置ける
  ...(process.env.SHAPE === 'spa' ? [] : [route('news', 'routes/news.tsx')]),
];
