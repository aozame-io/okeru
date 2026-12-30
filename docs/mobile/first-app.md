# Your first app

You make a small app for notes and open it on a simulator or an emulator. You need [Bun](https://bun.sh), and Xcode on a Mac for iPhone and iPad, or Android Studio for Android. See [what you need](introduction.md#what-you-need).

## 1. Make a web app

```sh
bun create vite notes --template vanilla-ts
cd notes
bun install
bun add -d @okeru/mobile@alpha
cp public/favicon.svg public/icon.svg
```

Keep the tag `@alpha`: this guide describes that version. The last line takes the picture that came with the project as the icon. Put your own `icon.svg` there later.

Write the name of the app into the `<title>` of `index.html`:

```html
<title>Notes</title>
```

## 2. Write the page

Replace `src/main.ts`:

```ts
// src/main.ts
const app = document.querySelector<HTMLDivElement>('#app')!;
app.innerHTML = '<form><input name="note" placeholder="A note" /></form><ul></ul>';
const input = app.querySelector('input')!;
const list = app.querySelector('ul')!;

const notes: string[] = JSON.parse(localStorage.getItem('notes') ?? '[]');
function show(): void {
  const lines = notes.map((note) => {
    const line = document.createElement('li');
    line.textContent = note;
    return line;
  });
  list.replaceChildren(...lines);
}
show();

app.querySelector('form')!.addEventListener('submit', (event) => {
  event.preventDefault();
  notes.push(input.value);
  localStorage.setItem('notes', JSON.stringify(notes));
  input.value = '';
  show();
});
```

This is an ordinary web page. Look at it in the browser with `bun run dev`, in a narrow window.

## 3. Give the app its id

```ts
// okeru.config.ts
import { defineConfig } from '@okeru/mobile/config';

export default defineConfig({
  mobile: { id: 'io.example.notes' },
});
```

The id is what the app is called among all apps. Use a domain of yours, written backwards. It can never be changed once the app is in a store.

## 4. Open it

```sh
bun run build
bunx @okeru/mobile
bunx @okeru/mobile run iphone
```

The first command builds the page, the second one writes the projects into `mobile`, and the third one builds the app and opens it on a simulator. For Android, start an emulator in Android Studio first, and then:

```sh
bunx @okeru/mobile run android
```

Write a note, close the app, and open it again. The note is still there.

`mobile` is written anew each time, so leave it out of git: add it to `.gitignore`.

## 5. Change something

After each change, run the three commands again. A script does it in one go, and most of the work can be done in the browser: [Development](developing.md).

Next: [what works in the app](in-the-app.md), [connect to your server](server.md), or [put it into the stores](stores.md).
