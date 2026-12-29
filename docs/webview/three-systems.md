# Make it for three systems

The app is made for the system that you run the command on. In GitHub Actions, one workflow makes it on all three:

```yaml
# .github/workflows/apps.yml
name: Apps
on: workflow_dispatch

jobs:
  app:
    strategy:
      matrix:
        os: [macos-latest, windows-latest, ubuntu-latest]
    runs-on: ${{ matrix.os }}
    permissions:
      contents: read
    steps:
      - uses: actions/checkout@v7
      - uses: actions/setup-node@v7
        with:
          node-version: 24
      - run: npm ci
      - run: npm run build
      - run: npx @okeru/webview dist --id io.example.app
      - name: NSIS, which makes the installer for Windows
        if: runner.os == 'Windows'
        run: choco install nsis --yes --no-progress
      - run: npx @okeru/webview installer native --maker "Example <hello@example.com>"
      - uses: actions/upload-artifact@v7
        with:
          name: ${{ matrix.os }}
          path: release
```

Start it under **Actions → Apps → Run workflow**. The installers are at the bottom of its page.

- The app for macOS runs on Apple silicon and Intel. With `--mac arm64` or `--mac x64` it is smaller, and runs only on that kind
- The app for Windows is for x64, and runs on Windows for ARM too
- The one for Linux is for the kind of the machine. For ARM, add `ubuntu-24.04-arm`
- To sign, sign the app before the step that makes the installer, and the installer before it is uploaded ([Sign the app](signing.md)). Put the certificates into the secrets of the repository

okeru makes and tries its own small app with these steps before a version goes to npm ([what is tried where](introduction.md#what-has-been-tried)). This file made an installer on each of the three on 2026-12-29, with 0.1.0-alpha.6.

## Updates

An app does not update itself ([why](limits.md)). Hand out the new installer: it is installed over the old one, and what the app stored stays. Your page can ask your server for the newest version, and link to it. Take `--app-version` from `package.json`, which is what happens without it.
