# Guide

New to okeru? Make [your first app](first-app.md): it takes a few minutes, and ends with an app that opens
without a network. For a project you already have, [add it to your framework](frameworks.md).

## I want to…

| What                                                          | Page                                        |
| ------------------------------------------------------------- | ------------------------------------------- |
| choose what is there without a network                        | [Offline](offline.md)                       |
| tell people that a new version is here                        | [Updates](updates.md)                       |
| have a button to install, set the icon, the name, the colours | [Installing](installing.md)                 |
| use it in an app where people sign in                         | [Signing in](signing-in.md)                 |
| let people send things without a network                      | [Sending later](sending.md)                 |
| send notifications                                            | [Notifications](notifications.md)           |
| take what other apps share, or open files                     | [Sharing and files](sharing.md)             |
| make an app that opens in its own window, without a browser   | [A window of its own](window.md)            |
| find out why something does not work, or take okeru out       | [When it does not work](troubleshooting.md) |
| look up an option or a function                               | [Options and functions](reference.md)       |

> [!CAUTION]
> Three mistakes harm people, and no error tells you about them. Read these before you publish:
>
> - Personal data stays on the device after signing out: [Signing in](signing-in.md)
> - The same thing is sent twice: [Sending later](sending.md#the-same-thing-can-arrive-twice)
> - Signing out is itself put off until later: [Sending later](sending.md#name-each-address)

## See it in an app

[Open the sample apps](https://aozame-io.github.io/okeru/demo/) on your phone, add one to the home screen,
and open it again in airplane mode. Their words are in Japanese. The code is in
[examples](https://github.com/aozame-io/okeru/tree/main/examples):

| App                                                                        | Made with | Shows                                                 |
| -------------------------------------------------------------------------- | --------- | ----------------------------------------------------- |
| [memo](https://github.com/aozame-io/okeru/tree/main/examples/memo)         | Svelte    | working without a network, a button for a new version |
| [timer](https://github.com/aozame-io/okeru/tree/main/examples/timer)       | Vue       | how to install in each browser, keeping the screen on |
| [album](https://github.com/aozame-io/okeru/tree/main/examples/album)       | React     | pictures shared from other apps                       |
| [reader](https://github.com/aozame-io/okeru/tree/main/examples/reader)     | Astro     | pages that open again once they were seen             |
| [budget](https://github.com/aozame-io/okeru/tree/main/examples/budget)     | hono/jsx  | two screens in one page, with Najimu                  |
| [todo](https://github.com/aozame-io/okeru/tree/main/examples/todo)         | React     | a number on the icon, with Najimu                     |
| [calendar](https://github.com/aozame-io/okeru/tree/main/examples/calendar) | Preact    | shortcuts on a long press of the icon, with Najimu    |
| [check](https://github.com/aozame-io/okeru/tree/main/examples/check)       | hono/jsx  | goes through what works on the device in your hand    |

## What has been tried

The service worker runs in Chromium, WebKit and Firefox on every change, and Vite with React, Preact,
Vue and Svelte, hono, Next.js, Astro, SvelteKit and Nuxt in Chromium. The code in this guide is checked against the types of okeru on every change.

**Not tried yet:** a real iPhone, the share menu of a real Android phone, a notification that came through
the servers of Google, Apple or Mozilla, and hosting on Vercel. Where a page of this guide depends on one
of them, it says so.
