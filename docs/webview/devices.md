# Devices

An app can find what is on the same network, such as printers and TVs.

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

## Kinds of devices

Only devices that say themselves that they are there are found, over mDNS and DNS-SD, which is also called Bonjour. The app does not try one address after the other. What a kind is called is in the manual of the device, or in [the list of IANA](https://www.iana.org/assignments/service-names-port-numbers/service-names-port-numbers.xhtml).

| Kind               | Such as                               |
| ------------------ | ------------------------------------- |
| `_ipp._tcp`        | printers                              |
| `_googlecast._tcp` | TVs and others with Google Cast       |
| `_airplay._tcp`    | TVs and others with AirPlay           |
| `_http._tcp`       | devices that have a page of their own |
| `_ssh._tcp`        | computers and servers to log in to    |

## What you get

| Part      | What it is                                                                            |
| --------- | ------------------------------------------------------------------------------------- |
| `name`    | what the device is called, such as `Living room printer`                              |
| `host`    | its name on the network, such as `printer.local`                                      |
| `address` | its IP address, such as `192.168.1.20`                                                |
| `port`    | the port                                                                              |
| `details` | what else it says of itself, which depends on the kind, such as `{ rp: 'ipp/print' }` |

This is what the device says of itself. Anybody on the network can say that they are a printer, so do not take it as proof.

## How long it looks

It looks for 3 seconds, and then gives all that it has found. `networkDevices('_ipp._tcp', { wait: 5000 })` changes that, from 100 to 30000 milliseconds. Call it again to see what has come and gone.

## Permission, and what it takes

- **macOS**: from macOS 15 on, the Mac asks the person the first time, with the text after `=` in `--allow`. After a no, or when there was no answer while it looked, you get a `NotAllowedError`. Let the person look again. They can change it in System Settings, under Privacy & Security, Local Network
- **Windows**: Windows 10 or later
- **Linux**: it takes [Avahi](https://avahi.org/). When that is not running, you get an `InvalidStateError`. The `.deb` recommends it
- **In a browser**: the list is always empty

## Speaking to a device

`fetch()` and `WebSocket` in the page reach a device only when it lets other sites in. For `fetch()`, its answers need the header `Access-Control-Allow-Origin`. Many devices that you can buy do not send it, and then the page cannot speak to them itself.
