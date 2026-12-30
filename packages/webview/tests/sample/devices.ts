import {
  appFetch,
  bluetoothDevices,
  networkDevices,
  type NetworkDevice,
  usbDevices,
} from '../../src/inPage';
import { write, type Handle } from './file';
import { outcome } from './outcome';

/** Looks for the device that ../devices.ts has put on the network, speaks to it at the address in the file, and asks what is plugged in. */
export async function findDevices(handle: Handle): Promise<void> {
  const file = await handle.getFile();
  const address = await file.text();
  let all: NetworkDevice[] = [];
  const network = await outcome(async () => {
    all = await networkDevices('_okeru-test._tcp');
    return all.length;
  });
  const device = all.find(({ name }) => name === '居間.1');
  const said = {
    network,
    device,
    // Of a kind that the app has not said that it looks for
    other: await outcome(() => networkDevices('_ipp._tcp')),
    wrong: await outcome(() => networkDevices('everything')),
    answer: await outcome(async () => {
      const answer = await appFetch(address);
      return answer.text();
    }),
    usb: await outcome(usbDevices),
    bluetooth: await outcome(bluetoothDevices),
    // What the web itself has for devices
    web: ['usb', 'bluetooth', 'serial', 'hid'].filter((name) => name in navigator),
  };
  await write(handle, JSON.stringify({ ...said, next: 'end' }));
}
