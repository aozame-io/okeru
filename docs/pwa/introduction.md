# Introduction

`@okeru/pwa` makes a web app installable and usable offline, whatever it is built with. It runs after your build and finishes the folder of files: it makes the web app manifest and the icons from one picture, links them from every page, and writes a service worker. You write no service worker, and it brings no dependencies.

![Three apps made with okeru on phones: a list of things to do, a household budget and a calendar](../images/samples-light.png)

The apps in the picture are open to try, on a phone too: [Sample apps](examples.md).

An open page is never reloaded behind the back of someone who is typing. It keeps the files of the version it was opened with, and says when a newer one is here ([Updates](updates.md)).

## Where to go next

| Page                                   | What you learn                                                                               |
| -------------------------------------- | -------------------------------------------------------------------------------------------- |
| [Install](install.md)                  | add okeru to a project                                                                       |
| [Your first app](first-app.md)         | make a small app and open it with the server stopped                                         |
| [Frameworks](frameworks/index.md)      | React, React Router, TanStack, Preact, Vue, Svelte, hono, Next.js, Astro, SvelteKit and Nuxt |
| [Offline](offline.md)                  | what is there without a network, and how to keep more                                        |
| [Move from another library](moving.md) | come from vite-plugin-pwa or next-pwa                                                        |
| [Troubleshooting](troubleshooting.md)  | find the reason                                                                              |

To hand out your app as a file with a window of its own, see [@okeru/webview](../webview/index.md). For an app in the App Store or on Google Play, see [@okeru/mobile](../mobile/index.md).

> [!CAUTION]
> Three mistakes harm the people who use your app, and give no error. Read about them before you publish:
>
> - Personal data stays on a device after signing out: [Signing in](signing-in.md)
> - The same thing arrives twice at your server: [Sending later](sending.md#the-same-thing-can-arrive-twice)
> - Signing out itself waits for a network: [Sending later](sending.md#name-each-address)

## What you need

- Bun, or Node 22.12 or later
- A build that writes a folder of files, or one of the servers in [Frameworks](frameworks/index.md)
- A place to publish that serves HTTPS. Browsers allow none of this without it, except on `localhost`

## What has been tried

On every change, the service worker runs in Chromium, WebKit and Firefox, and each framework of this guide in Chromium. The code in this guide is checked against the types of okeru, except the parts written in the language of a framework (`.vue`, `.svelte`, `.astro`, `.jsx`).

**Not tried yet:** a real iPhone, the share menu of a real Android phone, notifications on iPhones, Macs and Android phones, and Vercel. The pages concerned say so too.
