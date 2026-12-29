# Open it from a terminal

An editor or a viewer is often wanted where a terminal is: `notes .` opens the folder that the terminal is in. Give your app a command, and let people switch it on.

```sh
bunx @okeru/webview dist --id io.example.app --command notes
```

In [`okeru.config.ts`](api/config.md) it is `command: 'notes'`. It has small letters from a to z, digits and `-`. The file of the program gets the same name.

## Let people switch it on

The command is not there by itself. Offer it in your settings or in a [menu](menus.md):

```ts
import { hasCommand, setCommand } from '@okeru/webview/page';

const box = document.querySelector<HTMLInputElement>('#command')!;
box.checked = await hasCommand();
box.addEventListener('change', async () => {
  try {
    await setCommand(box.checked);
  } catch (error) {
    if ((error as Error).name === 'InvalidModificationError')
      document.querySelector('#why')!.textContent = 'Another app has this command already.';
  }
  box.checked = await hasCommand();
});
```

A command of another app is never replaced: `setCommand(true)` then fails with an `InvalidModificationError`.

| System  | Where the command goes               | When the app is removed                               |
| ------- | ------------------------------------ | ----------------------------------------------------- |
| macOS   | `/usr/local/bin`, may ask a password | it stays. Offer to switch it off, or delete that file |
| Windows | the `Path` of the person             | it is gone                                            |
| Linux   | `~/.local/bin`                       | it is gone, when a `.deb` is removed                  |

- When the person cancels the password on macOS, `setCommand()` fails with an `AbortError`. The app has to be in the applications first, and not on the disk it came on
- On Windows, only terminals opened from then on know the command. When the app was installed for everyone, others who switched it on keep an entry in their `Path` that leads nowhere
- On Ubuntu, `~/.local/bin` is found after the next login if the folder was not there before

## What the app gets

`notes`, `notes a.txt` and `notes ./folder` open the app, or go to the one that is open. The terminal is free again at once. The page gets the files through `launchQueue`, as if they were [opened in the file manager](files.md#files-that-the-app-opens). With [`focus-existing`](links.md#stay-in-one-window), they come to the window that is there.

There are no options of your own: a word that begins with `-` is taken for the name of a file.
