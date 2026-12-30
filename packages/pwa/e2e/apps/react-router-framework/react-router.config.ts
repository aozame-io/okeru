const { SHAPE } = process.env;

export default {
  ssr: SHAPE === 'server',
  ...(SHAPE === 'static' ? { prerender: true } : {}),
};
