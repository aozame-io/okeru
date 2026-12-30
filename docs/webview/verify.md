# Touch ID and Windows Hello

Before the app shows or does something that others at the computer should not get to, the system can ask the person to show that the computer is theirs: with a finger, a face, a PIN or a password.

```ts
import { canVerifyPerson, verifyPerson } from '@okeru/webview/page';

const button = document.querySelector<HTMLButtonElement>('#show-diary')!;
const diary = document.querySelector<HTMLElement>('#diary')!;
button.hidden = !(await canVerifyPerson());
button.addEventListener('click', async () => {
  if ((await verifyPerson('show the diary')) === 'verified') diary.hidden = false;
});
```

Say that the app uses it:

```sh
bunx @okeru/webview --id io.example.app --allow identity
```

The app needs no certificate for this.

## What the person sees

| System  | It asks for                                                                                          |
| ------- | ---------------------------------------------------------------------------------------------------- |
| macOS   | Touch ID or an Apple Watch, and the password of the Mac when there is none or the person chooses it  |
| Windows | Windows Hello: a face, a finger or the PIN, whichever the person has set up                          |
| Linux   | nothing. `canVerifyPerson()` is `false`, as Linux has no such question that an app can ask by itself |

The text that you give is shown in it. macOS puts it into a sentence, "App is trying to show the diary", so begin with a verb and leave out the full stop. In Japanese, `日記を表示` fits.

Your app and okeru never get a finger, a face, a PIN or a password. The system compares them, and says only how it went.

## What comes back

| `verifyPerson()` gives | When                                                                      | What the app can do                            |
| ---------------------- | ------------------------------------------------------------------------- | ---------------------------------------------- |
| `'verified'`           | it is the person                                                          | go on                                          |
| `'refused'`            | they closed the question, or were not known after some tries              | stay as it was, and let them try again         |
| `'unavailable'`        | nothing is set up, the computer has none of it, on Linux and in a browser | use another way, such as a password of the app |

Do not take `'unavailable'` for a yes. A person without Windows Hello would get in without being asked.

`canVerifyPerson()` says before whether the system can ask. It does not say whether it will be a finger or a password.

## What it keeps safe

It keeps out somebody who sits down at a computer that was left open. It is a question of the app, and no lock on the data:

- What the app stored is on the disk as it was before, and another program of the same person can read it
- If somebody else's code gets into your page, that code can leave the question out

For a password or a token, let the system [give it out only after it has asked](secrets.md#only-for-the-person-at-the-computer): that is a lock. And do not send "it was verified" to a server as a proof. The server cannot check it.

## Signing in to a server

That is another thing: a passkey (WebAuthn), where the server checks a signature. A passkey belongs to the domain of its server, and the page in the window comes from `app://localhost` (`http://app.localhost` on Windows). So the page in the window cannot use the passkeys of your server. Let people sign in on a page of your server, which a link opens in their browser.

## What has been tried

The refusal of an app without `--allow identity`, and the answer on a computer that has nothing set up, are tried on every system. A real finger, face or PIN has not been tried yet.
