# Check the app with okeru doctor

In the folder of the project, after a build:

```sh
bunx okeru doctor
```

And at the app where you published it:

```sh
bunx okeru doctor https://your-app
```

It says what is wrong and what to do about it, and changes nothing. It looks for what the build itself cannot
tell you:

| Where              | What it finds                                                                                                                                                                                                  |
| ------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| In the project     | okeru is not a part of the build, files that changed or went missing after okeru had finished, a second PWA library, a `dev` script that does not clean up                                                     |
| Where it is served | no HTTPS, a missing manifest or service worker, files that do not come or were changed by the host, a page outside the folder of the service worker, a `Content-Security-Policy` or `Cache-Control` in the way |

- For an address, it fetches the page and every file that is kept, as a first visit does
- A mistake (`✗`) makes the command fail, so it can run in CI. A warning (`!`) does not
- Name the folder if it is not found by itself: `okeru doctor my-folder`. If you gave `--also` or `--worker`
  to the build, give them here too. What is in [okeru.config.ts](api/config.md) is known, and a mistake in the file is found
- A build that is started by something else than a script of `package.json` is not seen. Name the folder there too
- It does not open the app. Whether your own code works without a network, only trying it shows

## In CI

Run it after the build. A mistake ends the job with an error, so a broken build is not published:

```yaml
- run: bun run build
- run: bunx okeru doctor
```
