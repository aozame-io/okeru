# System information

A page in the window can find out about the computer it runs on. In a browser these functions give `undefined` or an empty list.

| Function                                  | `--allow` | What it says                                  |
| ----------------------------------------- | --------- | --------------------------------------------- |
| [`systemInfo()`](#the-system)             |           | the system, its version and the processor     |
| [`deviceInfo()`](#its-name-and-addresses) | `device`  | the name of the computer and its IP addresses |
| [`systemLoad()`](#how-busy-it-is)         | `load`    | how busy the processors are, memory and disk  |
| [`openApps()`](#the-apps-that-are-open)   | `apps`    | the apps that are open, and which is in front |

## The system

`systemInfo()` says which system the app runs on. Use it where the steps you show, or what you offer, are not the same on every system:

```ts
import { systemInfo } from '@okeru/webview/page';

const system = await systemInfo();
if (system?.os === 'macos') {
  console.log(system.name, system.version, system.cpu); // macOS 27.3 arm64
}
```

| Name      | What it is                                                                                                                                     |
| --------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| `os`      | `'macos'`, `'windows'` or `'linux'`                                                                                                            |
| `name`    | such as `macOS`, `Windows 11 Pro` or `Ubuntu`                                                                                                  |
| `version` | such as `27.3`, `10.0.26200` or `24.04`. Windows 11 also begins with `10.0`. Some kinds of Linux, such as Arch, have none, and it is empty     |
| `cpu`     | `'arm64'` (such as Apple silicon) or `'x64'` (such as Intel). It is that of the computer, also when it translates an app for another processor |

- No `--allow` is needed. It says nothing about the person, such as the name of the computer
- To find out whether the web view can do something, look for the function itself, such as `'Notification' in window`, and not for the version

## Its name and addresses

Allow it with `--allow device`:

```ts
import { deviceInfo } from '@okeru/webview/page';

const device = await deviceInfo();
console.log(device?.name); // Aoi's MacBook Air
console.log(device?.addresses); // ['192.168.1.5', '2001:db8::5']
```

- `addresses` has the IPv4 and IPv6 addresses in the network the computer is in. The one it sends from comes first, and without a network the list is empty. Those that only this computer can use, such as `127.0.0.1` and `fe80::…`, are left out
- The name often has that of the person in it, and an address can lead to them, too. Say what you use them for, and do not send them anywhere without need

### The address that others see

On the internet, the computer mostly has another address: that of the router. Only a server out there can tell it, so ask one of your own with `fetch`, and write its address into [`connect`](connect.md). With [Hono](https://hono.dev) on Bun (`bun add hono @hono/bun`), it is:

```ts
import { getConnInfo } from '@hono/bun';
import { Hono } from 'hono';
import { cors } from 'hono/cors';

const app = new Hono();
app.get('/ip', cors(), (c) => c.json({ address: getConnInfo(c).remote.address }));

export default app;
```

```ts
const answer = await fetch('https://api.example.com/ip');
const { address } = await answer.json();
```

`cors()` lets [the page of the app](in-the-window.md) read the answer. Behind a proxy or a CDN, the server sees the address of that one, and finds the person's in a header, such as `X-Forwarded-For`.

## How busy it is

Allow it with `--allow load`:

```ts
import { systemLoad, onSystemLoad } from '@okeru/webview/page';

const load = await systemLoad();

const stop = onSystemLoad(
  ({ cpu, memory, disk }) => {
    console.log(`CPU: ${Math.round(cpu * 100)}%`);
    console.log(`Memory: ${memory.used} / ${memory.total}`);
    console.log(`Free on the disk: ${disk.total - disk.used}`);
  },
  { everyMs: 5000 },
);

stop();
```

- `systemLoad()` tells it once. It takes half a second, for `cpu` is what the processors did in that time
- `onSystemLoad()` tells it again and again, every 2 seconds, or every `everyMs` milliseconds. Less than 1000 is taken as 1000. While the window is hidden or minimized it measures nothing, so your app does not become a load itself
- `cpu` goes from 0 to 1, for all processors together
- `memory` and `disk` are in bytes. `memory.used` leaves out what the system can take back at any time. On a Mac that is how the Activity Monitor counts it
- `disk` is the one with the home folder of the person. The Finder may show more free space, for it adds what macOS could delete

## The apps that are open

Allow it with `--allow apps`:

```ts
import { openApps } from '@okeru/webview/page';

const apps = await openApps();
const isBrowsing = apps.some(({ id }) => id === 'com.apple.Safari');
const front = apps.find(({ isFront }) => isFront);
```

| Name      | What it is                                                                                                                      |
| --------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `id`      | what the system knows it by: `com.apple.Safari` on macOS, `chrome.exe` on Windows, `org.mozilla.firefox` on Linux. Compare this |
| `name`    | what people call it, and may be in their language                                                                               |
| `isFront` | whether the person is using it now. `undefined` where the system does not tell                                                  |

- The apps are those in the Dock of macOS or in the taskbar of Windows and Linux, and your own is one of them. What only runs in the background is not there
- It has no titles of windows, for these have the names of files and people in them. Other apps cannot be closed or used with it
- On Linux with Wayland, only GNOME and KDE tell which apps there are, and nobody tells which is in front. This has not been tried on a real desktop
- Which apps somebody has open says a lot about them. Tell them why you look
