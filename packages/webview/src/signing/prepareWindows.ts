/** Whether this computer can sign for Windows. A certificate is bought from others, and no program can do that for anyone. */
import type { Step } from './prepare';
import { signtool, storedCertificates } from './windows';

export async function prepareWindows(): Promise<Step[]> {
  const [tool, found] = await Promise.all([signtool(), storedCertificates()]);
  return [
    {
      done: tool !== undefined,
      what: 'SignTool of the Windows SDK',
      how:
        tool === undefined
          ? ['Install it: https://developer.microsoft.com/windows/downloads/windows-sdk']
          : [],
    },
    {
      done: found.length > 0,
      what: 'a certificate for signing programs',
      how:
        found.length > 0
          ? found.map(({ name, until }) => `${name}, until ${until}`)
          : [
              'Buy one, or sign with a service. The key of one that Windows trusts comes on a device or stays with the service.',
              'One on a device is found here once its driver is installed. For a service, say its command in okeru.config.ts:',
              'https://aozame-io.github.io/okeru/webview/signing#windows',
            ],
    },
    { done: found.length > 0 && tool !== undefined, what: 'okeru-webview installer --sign' },
  ];
}
