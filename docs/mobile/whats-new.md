# What's new

What changed for `@okeru/mobile`, newest first. All packages get the same version at the same time. For the others, see what's new in [@okeru/pwa](../pwa/whats-new.md) and [@okeru/webview](../webview/whats-new.md). `bunx @okeru/mobile --version` says which one you have.

## 0.2.0-alpha.8

31 December 2026

**Added:**

- `dev` and `run` also open the app on [your own iPhone or iPad](developing.md#on-your-own-iphone-or-ipad), by its name: `bunx @okeru/mobile dev iphone --on "Dana's iPhone"`. This has not been tried on a real one yet

## 0.2.0-alpha.7

31 December 2026

**Added:**

- `bunx @okeru/mobile dev iphone` shows your page [in the app while you write it](developing.md): what you save is there at once. It works on simulators, emulators and Android phones
- [`signInAt()`](signing-in.md) signs the person in with Google and other services, in the browser of the device, and comes back into the app

## 0.2.0-alpha.6

31 December 2026

**Added:**

- The name of the app, and why it wants the camera and others, can be [in many languages](stores.md#in-many-languages)
- In `allow`, `true` is the same as an empty text. For iPhones, the build tells you where a reason is missing

**Changed:**

- The [folder of your build](introduction.md#make-the-projects) is found by itself, as in the other packages
- A command, an option or a value that is written wrong is answered with the nearest right one, such as `Did you mean --allow?`

## 0.2.0-alpha.4

30 December 2026

**Fixed:**

- On Android, saving a large file, such as a video of 96 MB, ended the app. A file now goes to the app in pieces, on iPhone and iPad too, and takes far less memory. While it is written, the page goes on

## 0.2.0-alpha.3

30 December 2026

**Fixed:**

- A project with the version `0.0.0`, which new projects of Vite have, stopped with an error unless it had a `build`

## 0.2.0-alpha.2

30 December 2026

**Fixed:**

- Where a comment in a page had the text `<head>` in it, what the app adds for the page, such as saving files and sharing, did not work
- On Android, a download opens in the browser only just after the person has touched the app

## 0.2.0-alpha.1

30 December 2026

The first version of `@okeru/mobile`. It makes a built web app an [app for iPhone, iPad and Android](introduction.md).

- One command writes a project for Xcode and one for Android Studio, with the whole web app in them. `run` builds the app and opens it
- The page saves files, shares, keeps the screen on, and asks for the camera, the microphone and the location, [under the names that it uses in a browser](in-the-app.md)
- The options can be in [`okeru.config.ts`](api/index.md), beside those of the other packages

**Not tried yet:** real phones and tablets, older systems, and handing an app in to a store. So far, the app was opened only on simulators of an iPhone and an iPad, and on an emulator of Android 16. [What has been tried](introduction.md#what-has-been-tried) has the whole list.
