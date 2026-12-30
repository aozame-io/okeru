# Troubleshooting

## The projects are not made

| It says                                     | Do this                                                                                       |
| ------------------------------------------- | --------------------------------------------------------------------------------------------- |
| `there is no built app here`                | build first. If the folder has another name than `dist`, `build` or `out`, name it            |
| `there is no folder …`                      | the folder or the command is written wrong, or the app is not built yet                       |
| `… has no index.html`                       | name the folder that the build wrote                                                          |
| `--id is missing`                           | give the app an id, such as `--id io.example.app`, or `id` in [okeru.config.ts](api/index.md) |
| `Android does not take the id …`            | begin every part between the dots with a letter                                               |
| `the app has no name`                       | write a `<title>` into `index.html`                                                           |
| `the app has no icon`                       | put `icon.svg`, or a square `icon.png` of 1024x1024, into `public` (`static` in SvelteKit)    |
| `… has other things in it`                  | `--out` names a folder that okeru did not make. Choose a new one                              |
| `the version … is too high for Google Play` | say a number of your own as [`build`](api/index.md)                                           |

## The app does not open

| It says                                               | Do this                                                                            |
| ----------------------------------------------------- | ---------------------------------------------------------------------------------- |
| `there is no app in …`                                | make the projects before `run`                                                     |
| `the app in … was not made for …`                     | name that device with `--for`, or leave `--for` out                                |
| `apps for iPhone and iPad can be built only on a Mac` | use a Mac with Xcode. Android works on any computer                                |
| `Xcode is needed, and was not found`                  | install Xcode from the App Store, and open it once                                 |
| `there is no simulator …`                             | add one in Xcode, in Window > Devices and Simulators                               |
| `the SDK of Android is needed, and was not found`     | install Android Studio and open it once, or say in `ANDROID_HOME` where the SDK is |
| `there is no Android phone or emulator`               | start an emulator in Android Studio, or connect a phone with USB debugging         |

## The screen stays empty

- The build is made for a folder such as `/my-app/`. Build for `/` (`base: '/'` in Vite)
- A script failed. [Look into the page](developing.md#look-into-the-page), and read the console
- What fails in `bunx vite preview` fails in the app, too

## I still see the old page

`run` only builds what is in `mobile`. After a change, build the page and make the projects anew first. [One script](developing.md#the-finished-app) does all of it.

## Requests fail

In most cases the server does not allow the app, or the address begins with `/` or `http://`: [Connect to your server](server.md).

## The camera, the microphone or the place is refused

Name it in [`allow`](api/index.md), and make the projects anew. If the person has said no before, they have to change it in the settings of the phone. On a simulator, removing the app makes it ask again.

## What I changed in Xcode or Android Studio is gone

`mobile` is written anew each time. What the [settings](api/index.md) do not have cannot be kept. If your app needs a project that you change by hand, take [Capacitor](https://capacitorjs.com).

## Can the same build be a website, too?

Yes. In the app there is no service worker, and [`@okeru/pwa`](../pwa/index.md) does not offer to install it. [`appSystem()`](in-the-app.md#whether-the-page-is-in-the-app) tells them apart. Only the address of [your server](server.md) may have to be another one.

## Do updates need the store?

Yes. The whole page is in the app, so each change is a [new version](stores.md#a-new-version).
