# Guide

New to okeru? Make [your first app](first-app.md): it takes a few minutes, and ends with an app that opens
without a network. For a project you already have, [add it to your framework](frameworks.md).

## I want to…

| What                                                          | Page                                        |
| ------------------------------------------------------------- | ------------------------------------------- |
| move from vite-plugin-pwa or next-pwa                         | [Move from another library](moving.md)      |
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
| try it on your phone first                                    | [Sample apps](examples.md)                  |

> [!CAUTION]
> Three mistakes harm people, and no error tells you about them. Read these before you publish:
>
> - Personal data stays on the device after signing out: [Signing in](signing-in.md)
> - The same thing is sent twice: [Sending later](sending.md#the-same-thing-can-arrive-twice)
> - Signing out is itself put off until later: [Sending later](sending.md#name-each-address)

## What has been tried

The service worker runs in Chromium, WebKit and Firefox on every change, and Vite with React, Preact,
Vue and Svelte, hono, Next.js, Astro, SvelteKit and Nuxt in Chromium. The code in this guide is checked against the types of okeru on every change.

**Not tried yet:** a real iPhone, the share menu of a real Android phone, a notification that came through
the servers of Google, Apple or Mozilla, and hosting on Vercel. Where a page of this guide depends on one
of them, it says so.
