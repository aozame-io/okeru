# Passwords and tokens

A password, or the token that your server gave, should not lie in `localStorage`: that is a file which any program of the person can read. Each system has a better place, and the app can use it:

```ts
import { getSecret, setSecret } from '@okeru/webview/page';

const signIn = (token: string) => setSecret('token', token);
const signedInWith = () => getSecret('token');
const signOut = () => setSecret('token', null);
```

`getSecret()` gives `undefined` when there is none. To take one away, give `null` to `setSecret()`.

Say that the app uses them:

```sh
bunx @okeru/webview dist --id io.example.app --allow secrets
```

| System  | Where it is                                                     | Who else can read it                                              |
| ------- | --------------------------------------------------------------- | ----------------------------------------------------------------- |
| macOS   | the keychain of the person                                      | another app only after the person has agreed                      |
| Windows | the credentials of Windows (Credential Manager)                 | other programs that the person runs                               |
| Linux   | the keyring of the desktop, such as GNOME Keyring (`libsecret`) | other programs that the person runs, once the keyring is unlocked |

- `getSecret()` and `setSecret()` only reach what this app put there. It is found by the `--id` of the app
- The text has at most 2560 bytes, which is the limit of Windows. For more, encrypt a file with a key that you keep here
- The system may ask the person to unlock the place. When they say no, `setSecret()` fails with a `NotAllowedError`. On Linux, `getSecret()` then gives `undefined`
- A Linux without a keyring fails with a `NotSupportedError`. Nothing is written anywhere else then, so ask for the password each time
- On macOS, [sign the app](signing.md). Without a certificate, macOS may take each new version for another app, and ask the person again
- Removing the app does not remove its secrets. Take them away when the person signs out
- In a browser, `setSecret()` keeps nothing and `getSecret()` gives `undefined`. Use the cookies of your server there

## Only for the person at the computer

With `verify`, the system gives the secret out only once the person has shown that the computer is theirs, with a finger, a face, a PIN or a password. It asks on every `getSecret()`:

```ts
import { getSecret, setSecret } from '@okeru/webview/page';

const keepToken = (token: string) => setSecret('bank', token, { verify: 'show your account' });
const takeToken = () => getSecret('bank');
```

```sh
bunx @okeru/webview dist --id io.example.app --allow secrets --allow identity
```

This is more than [`verifyPerson()`](verify.md), which the app has to ask for by itself. Here the text is locked with a key that the system uses only after it has asked, so another program that reads the place cannot open it without the person being asked.

| System  | What locks it                       | When it asks                                   | What it shows              |
| ------- | ----------------------------------- | ---------------------------------------------- | -------------------------- |
| macOS   | a key in the Secure Enclave         | on `getSecret()`                               | the words of `verify`      |
| Windows | the key of the app in Windows Hello | on `setSecret()` and on `getSecret()`          | the words of Windows alone |
| Linux   | nothing                             | `setSecret()` fails with a `NotSupportedError` | nothing                    |

- When the person says no or is not known, it fails with a `NotAllowedError`. The secret stays, so let them try again
- Where nothing is set up, `setSecret()` fails with a `NotSupportedError` and keeps nothing. `canVerifyPerson()` says so before
- The text has at most 2048 bytes, and `verify` at most 100 letters
- It opens only on this computer. After Windows Hello was set up anew, or on another computer, `getSecret()` fails. So keep only what the person can get again, such as a token, and never the one key to their data
- Once the page has the text, it is like any other text in the page. Take it out late, and let go of it early

A real finger, face or PIN has not been tried yet. On Windows, the part that locks and opens has only been tried without Windows Hello.

## What it does not keep out

Script that somebody else got into your page can ask for the secrets too, as it can for all that your page can. This is against other programs and against whoever finds the files, not against that.
