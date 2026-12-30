# Compared with Tauri and Electron

Tauri is a tool of the same kind as `@okeru/webview`: it makes desktop apps that show their pages in the web view of the system. Electron puts a whole browser, Chromium, into every app instead. The numbers here come from the same pages, made into an app with each of the three.

## Which one to take

| Your app                                                  | Take             |
| --------------------------------------------------------- | ---------------- |
| is a web app that is finished, and is to have a window    | `@okeru/webview` |
| needs Rust code of your own inside its window             | Tauri            |
| calls a program of your own that comes with it            | any of the three |
| has to look the same on every system, in the same browser | Electron         |

## The time to build

From the folder with the pages to the finished installer, after one line of a page has changed. The app is almost empty. Tauri has its settings for the smallest app, here and in the other tables.

| System  | `@okeru/webview` | Tauri | Electron |
| ------- | ---------------- | ----- | -------- |
| macOS   | 8.8 s            | 46 s  | 30 s     |
| Windows | 1.2 s            | 31 s  | 43 s     |
| Linux   | 0.2 s            | 21 s  | 62 s     |

okeru is fast here because it builds no Rust. The window is finished already, and your pages are put next to it. Tauri builds Rust for each app, and that is why it can take Rust code of your own into the window. In okeru, code of your own is a program beside the window: [functions in Rust](rust.md), which the page calls with their types, or [a program in any other language](helper.md). In Tauri such a program is a sidecar. With Rust of your own, okeru has to build that as well, but still not the window.

Electron builds no Rust either, but packs its browser into the installer every time.

The first build takes Tauri longer: 114 seconds on Linux and 148 on Windows, against 0.2 and 3.9 with okeru, on an app with 8.8 MB of pages. On macOS, most of the time of okeru goes into laying out the window of the `.dmg`.

This is the time for the files that you hand out. While you work on the pages, all three show a change without a new build. With okeru, that is [the development mode](developing.md).

## The size

In MB, for the same almost empty app.

| System             | `@okeru/webview` | Tauri | Electron |
| ------------------ | ---------------- | ----- | -------- |
| macOS, installer   | 0.94             | 0.98  | 121      |
| macOS, installed   | 2.07             | 2.12  | 271      |
| Windows, installer | 0.66             | 0.83  | 121      |
| Windows, installed | 2.01             | 2.01  | 375      |
| Linux, installer   | 0.87             | 1.12  | 101      |
| Linux, installed   | 2.08             | 2.47  | 288      |

**With large pages, the installed app is larger than one made with Tauri.** Tauri compresses the pages, and okeru leaves them as files. With 8.8 MB of pages, the app takes 10.9 MB on Linux, and 6.9 MB with Tauri. The installer is still the smaller one there: 5.3 and 5.5 MB.

With the settings that `create-tauri-app` writes, Tauri makes larger installers: 1.15 MB on macOS, 0.97 MB on Windows and 1.34 MB on Linux. Building again then takes 57, 52 and 24 seconds.

## Start and memory

`@okeru/webview` and Tauri start equally fast and take the same memory, as the web view of the system does most of the work in both. Electron started faster in this test: 0.23 seconds on Windows, against 0.38 with okeru. It took more memory on macOS (87 MB, against 44 with okeru) and less on Linux (264 and 297 MB).

The computers of this test have no graphics card, so the difference may be another one on yours.

## How it was measured

- On 30 December 2026, in GitHub Actions: `macos-15` (Apple silicon), `windows-2025` and `ubuntu-24.04`
- `@okeru/webview` 0.1.0, Tauri 2.13.1, and Electron 45.8.2 with electron-builder 26.18.0
- Tauri has the settings that [its guide](https://v2.tauri.app/concept/size/) gives for a small app, and electron-builder its defaults
- On macOS, the sizes and the times to build are those of apps for Apple silicon only. From 0.2.0 on, okeru makes only such apps. Without further options, 0.1.0 makes one that also runs on Intel, with an installer of 1.8 MB
- Each number is the middle one of 5 builds, of 3 first builds, or of at least 15 starts
- The scripts are in [oss-bench](https://github.com/aozame-io/oss-bench/tree/main/okeru), with the raw values of newer versions. Anyone can run them again
