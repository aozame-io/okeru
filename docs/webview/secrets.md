# Passwords and tokens

A password, or the token that your server gave, should not lie in `localStorage`: that is a file which any program of the person can read. Each system has a better place, and the app can use it:

```ts
import { getSecret, setSecret } from '@okeru/webview/page';

const signIn = (token: string) => setSecret('token', token);
const signedInWith = () => getSecret('token');
const signOut = () => setSecret('token', null);
```

`getSecret()` gives `null` when there is none, and `null` for `setSecret()` takes it away.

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
- The system may ask the person to unlock the place. When they say no, `setSecret()` fails with a `NotAllowedError`. On Linux, `getSecret()` then gives `null`
- A Linux without a keyring fails with a `NotSupportedError`. Nothing is written anywhere else then, so ask for the password each time
- On macOS, [sign the app](signing.md). Without a certificate, macOS may take each new version for another app, and ask the person again
- Removing the app does not remove its secrets. Take them away when the person signs out
- In a browser, `setSecret()` keeps nothing and `getSecret()` gives `null`. Use the cookies of your server there

Script that somebody else got into your page can ask for the secrets too, as it can for all that your page can. This is against other programs and against whoever finds the files, not against that.
