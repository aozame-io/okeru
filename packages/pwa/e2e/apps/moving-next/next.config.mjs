import withPwa from '@ducanh2912/next-pwa';

const { OLD } = process.env;
const config = { env: { OLD: OLD ?? '' } };
export default OLD ? withPwa({ dest: 'public' })(config) : config;
