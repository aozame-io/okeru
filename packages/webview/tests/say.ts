/** Two devices, for the probe of Windows. */
import { appear } from './responder';

const tell = {
  service: '_okeru-test._tcp',
  port: 4321,
  details: ['model=テスト', 'path=/a=b', 'Color'],
};
const all = await Promise.all([
  appear({ ...tell, name: '居間.1', host: 'okeru-test-device' }),
  appear({ ...tell, name: 'plain', host: 'okeru-test-plain' }),
]);
console.error('says');
await Bun.sleep(150_000);
all.forEach((one) => one[Symbol.dispose]());
