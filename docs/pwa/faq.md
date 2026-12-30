# Questions

## Do I have to write a service worker?

No. okeru writes it from the files of your build. If you need something it does not do, you can [add a script of yours](worker-code.md).

## Do I have to give the app a version?

No. The version is made from the content of the files. If a build has the same files, there is nothing new to download.

## Is `@okeru/pwa` or `@okeru/webview` right for me?

`@okeru/pwa` when people open your app in a browser. They can install it from there, and new versions reach them by themselves. [`@okeru/webview`](../webview/index.md) when you hand out a file for macOS, Windows and Linux, or need menus, the tray or a folder of the computer. The same build works in both.

## Does it work on an iPhone?

The service worker is tried on every change in WebKit, the engine of Safari, but no real iPhone has been tried. People add the app from the share menu, and `install()` shows them how: [An install button](install-button.md).

## Why do people see the old version once after I publish?

The app opens from the device, and looks for a new version afterwards. That is why it opens at once, also on a slow network. [Updates](updates.md) shows how to offer the new one with a button.

## Can the page reload by itself when a new version is here?

You can call `update()` from your code, but what was typed and not saved is lost. For a time after which it always reloads, there is [`within`](updates.md#set-a-limit), and for deciding with code of your own, [`reload`](updates.md#decide-with-code-of-your-own). Without them, okeru never does it by itself.

## How much space does it take?

The files of the build, without those of more than 5 MB that were never used. The build prints the number and the size. What you add with `keep` and `visited` has a limit for the number and for the days.

## Can I have several apps on one site?

Yes, each in a folder of its own: [Publish](publish.md#in-a-folder-of-a-site).

## Does it send anything to okeru?

No. okeru has no server. Nothing about your app or the people who use it is sent to us.

## How do I get rid of it?

[Take okeru out again](troubleshooting.md#take-okeru-out-again). Deleting `sw.js` is not enough.
