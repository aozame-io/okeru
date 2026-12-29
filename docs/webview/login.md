# Open at login

The app can open when the person logs in to the computer. Ask them first, such as with a switch in your settings:

```ts
import { opensAtLogin, setOpensAtLogin } from '@okeru/webview/page';

const box = document.querySelector<HTMLInputElement>('#at-login')!;
box.checked = await opensAtLogin();
box.addEventListener('change', () => {
  void setOpensAtLogin(box.checked, { hidden: true });
});
```

With `hidden`, the window is not shown then. The person needs [the tray](tray.md) to get to the app, so allow both:

```sh
bunx @okeru/webview dist --id io.example.app --allow login --allow tray
```

- `opensAtLogin()` says how it is now. In a browser it is always `false`
- `setOpensAtLogin(false)` takes it out again
- Putting the app into the login and out again is a part of [what is tried](introduction.md#what-has-been-tried), but a real login has not been tried
