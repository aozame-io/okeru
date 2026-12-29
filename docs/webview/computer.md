# The computer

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
- In a browser it is `null`
- To find out whether the web view can do something, look for the function itself, such as `'Notification' in window`, and not for the version
