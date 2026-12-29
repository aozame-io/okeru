/** What the page is told of the devices, by `messages.json`. */
import { expect, test } from 'bun:test';

import messages from './messages.json';

test('a device is read as the window gives it', async () => {
  const { devicesIn } = await import('../src/page/devices');
  const { networkDevice: device } = messages;
  expect(await devicesIn(Response.json([device]))).toEqual([device]);
  await expect(devicesIn(Response.json([{ ...device, port: 'a' }]))).rejects.toThrow('form');
});

test('a USB device is read as the window gives it', async () => {
  const { usbIn } = await import('../src/page/devices');
  const { usb } = messages;
  expect(await usbIn(Response.json([usb]))).toEqual([usb]);
  await expect(usbIn(Response.json([{ ...usb, vendorId: null }]))).rejects.toThrow('form');
});

test('a Bluetooth device is read as the window gives it', async () => {
  const { bluetoothIn } = await import('../src/page/devices');
  const { bluetooth } = messages;
  expect(await bluetoothIn(Response.json([bluetooth]))).toEqual([bluetooth]);
  await expect(bluetoothIn(Response.json([{ name: 'a' }]))).rejects.toThrow('form');
});
