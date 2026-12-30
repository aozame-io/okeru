# Contributing

Issues and pull requests are welcome in English or Japanese（日本語でも書けます）. The comments in the code of the tests and scripts are in Japanese, and so are most commits. Yours may be in English.

For a larger change, or a new name in the API, open an issue first. Security problems go to [private reporting](SECURITY.md), not into an issue.

## Set it up

You need [mise](https://mise.jdx.dev). It installs the right versions of Bun, Rust and the other tools:

```sh
git clone https://github.com/aozame-io/okeru
cd okeru
mise trust
mise install
mise run check
```

`mise run check` does what CI does first: formatting, lint, types and the quick tests. There are no scripts in `package.json`. `mise tasks` lists all tasks.

## Where things are

| Folder             | What is in it                                                                        |
| ------------------ | ------------------------------------------------------------------------------------ |
| `packages/pwa`     | `@okeru/pwa`: the build, the service worker and the functions for the page           |
| `packages/webview` | `@okeru/webview`. The window itself is in `host`, in Rust                            |
| `packages/mobile`  | `@okeru/mobile`. The Swift and Java are in `native`                                  |
| `packages/core`    | what several packages use. Not on npm                                                |
| `packages/config`  | the shape of `okeru.config.ts`. Not on npm                                           |
| `docs`             | the guide. English in `docs/pwa` and so on, Japanese in the same places of `docs/ja` |
| `examples`         | the sample apps                                                                      |

## Test what you changed

| You changed                        | Run                                                                   |
| ---------------------------------- | --------------------------------------------------------------------- |
| anything                           | `mise run check`                                                      |
| the service worker or the page     | `mise run test:e2e` and `mise run test:apps`                          |
| the window, in Rust                | `mise run lint:rust`, `mise run test:rust` and `mise run test:window` |
| the entry points or `package.json` | `mise run test:install` and `mise run test:together`                  |
| the guide                          | `mise run check`. `mise run site:dev` shows the site                  |

`mise run test:e2e:install` gets the browser for the tests. The window needs WebKitGTK 4.1 on Linux. If a test needs a system that you do not have, say so in the pull request, and CI or we will run it.

## Rules that surprise people

- No loops (`for`, `while`): use `map`, `filter` and `find`. Lint tells you
- No Node and no `typescript` among the dependencies. Bun checks the types and runs the tests
- `@okeru/pwa` has no dependencies at run time, and stays that way
- A page of the guide changes in both languages, with the same code. Do not worry if you know only one of them: say so, and we write the other
- A function that the page can call is described in `docs/*/api`. When its types change, run `mise run docs:api`, and write what is new in both languages. A test tells you what is missing
- Versions and publishing are up to the maintainers

[CLAUDE.md](CLAUDE.md) has all rules in detail, in Japanese.
