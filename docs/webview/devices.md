# Devices

An app can see what is on the same network, [what is plugged in by USB](#devices-on-usb), and [what is paired over Bluetooth](#devices-on-bluetooth).

## Devices on the network

These are printers, TVs and others on the same network.

```ts
import { networkDevices } from '@okeru/webview/page';

const printers = await networkDevices('_ipp._tcp');
printers.forEach(({ name, address, port }) => console.log(name, address, port));
```

Say when you make the app that it uses `network`, and which kinds of devices it looks for. The page can look for no others.

```sh
bunx @okeru/webview dist --id io.example.app --allow "network=To find your printer" --service _ipp._tcp
```

In [okeru.config.ts](api/config.md) it is:

```ts
import { defineConfig } from '@okeru/webview/config';

export default defineConfig({
  webview: {
    page: 'dist',
    id: 'io.example.app',
    allow: { network: 'To find your printer' },
    services: ['_ipp._tcp'],
  },
});
```

### Kinds of devices

Only devices that say themselves that they are there are found, over mDNS and DNS-SD, which is also called Bonjour. The app does not try one address after the other. What a kind is called is in the manual of the device, or in [the list of IANA](https://www.iana.org/assignments/service-names-port-numbers/service-names-port-numbers.xhtml).

| Kind               | Such as                               |
| ------------------ | ------------------------------------- |
| `_ipp._tcp`        | printers                              |
| `_googlecast._tcp` | TVs and others with Google Cast       |
| `_airplay._tcp`    | TVs and others with AirPlay           |
| `_http._tcp`       | devices that have a page of their own |
| `_ssh._tcp`        | computers and servers to log in to    |

### What you get

| Part      | What it is                                                                            |
| --------- | ------------------------------------------------------------------------------------- |
| `name`    | what the device is called, such as `Living room printer`                              |
| `host`    | its name on the network, such as `printer.local`                                      |
| `address` | its IP address, such as `192.168.1.20`                                                |
| `port`    | the port                                                                              |
| `details` | what else it says of itself, which depends on the kind, such as `{ rp: 'ipp/print' }` |

This is what the device says of itself. Anybody on the network can say that they are a printer, so do not take it as proof.

### How long it looks

It looks for 3 seconds, and then gives all that it has found. `networkDevices('_ipp._tcp', { wait: 5000 })` changes that, from 100 to 30000 milliseconds. Call it again to see what has come and gone.

### Permission, and what it takes

- **macOS**: from macOS 15 on, the Mac asks the person the first time, with the text after `=` in `--allow`. After a no, you get a `NotAllowedError`. Until there is an answer, you get that or an empty list. Let the person look again. They can change it in System Settings, under Privacy & Security, Local Network
- **Windows**: Windows 10 or later
- **Linux**: it takes [Avahi](https://avahi.org/). When that is not running, you get an `InvalidStateError`. The `.deb` recommends it
- **In a browser**: the list is always empty

### Speaking to a device

Write [`--connect local`](connect.md), or the app reaches no device. [`appFetch()`](fetch.md) then speaks to all of them. `fetch()` in the page speaks only to those whose name ends in `.local`, and only when they let other sites in. They do that with the header `Access-Control-Allow-Origin`, which many devices that you can buy do not send.

## Devices on USB

This is a list of what is plugged into the computer by USB. Say when you make the app that it uses `usb`. The person is asked on none of the three systems.

```ts
import { usbDevices } from '@okeru/webview/page';

const devices = await usbDevices();
// [{ name: 'USB Keyboard', maker: 'Logitech', vendorId: 0x046d, productId: 0xc31c }]
```

```sh
bunx @okeru/webview dist --id io.example.app --allow usb
```

| Part        | What it is                                                               |
| ----------- | ------------------------------------------------------------------------ |
| `name`      | what the product is called. Empty when the device does not say           |
| `maker`     | who has made it. Empty when the device does not say, and on Windows      |
| `vendorId`  | the number of the maker, which is mostly written as `0x046d`             |
| `productId` | the number of the product. With `vendorId`, it tells which product it is |

- Devices inside of the computer are in it when they are on USB, such as many cameras. Hubs are not
- The serial number of a device is left out, as a page could know the person again by it
- Call it again to see what has been plugged in and pulled out
- It is only a list. The app cannot send anything to a USB device
- In a browser the list is always empty

## Devices on Bluetooth

This is a list of what the person has paired with the computer, and whether it is connected now. Say when you make the app that it uses `bluetooth`.

```ts
import { bluetoothDevices } from '@okeru/webview/page';

const devices = await bluetoothDevices();
// [{ name: 'Living room speaker', connected: true }]
```

```sh
bunx @okeru/webview dist --id io.example.app --allow "bluetooth=To show whether your headphones are connected"
```

| Part        | What it is                              |
| ----------- | --------------------------------------- |
| `name`      | what the settings of the system call it |
| `connected` | whether it is connected now             |

- **macOS**: the Mac asks the person the first time, with the text after `=` in `--allow`. The app waits for the answer for up to a minute. After a no, or without an answer, you get a `NotAllowedError`. They can change it in System Settings, under Privacy & Security, Bluetooth
- **Windows**: the person is not asked
- **Linux**: it takes [BlueZ](https://www.bluez.org/), which most desktops have. Without it the list is empty. The person is not asked
- Devices that are only near are not in it. The person pairs a new one in the settings of the system
- The address of a device is left out, as a page could know the person again by it
- Call it again to see what has come and gone
- It is only a list. The app cannot send anything to a Bluetooth device
- In a browser the list is always empty
