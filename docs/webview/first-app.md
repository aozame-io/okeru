# Your first app

You make a small app for notes, open it in its window, and make an installer for it. This takes a few minutes. You need [Bun](https://bun.sh), or [npm](install.md#with-npm).

## 1. Make a web app

```sh
bun create vite notes --template vanilla-ts
cd notes
bun install
bun add -d @okeru/webview@alpha
```

If the last command has a tag such as `@alpha`, keep it: this guide describes that version. Without the tag, you get the latest stable release, which does not have everything that is described here.

## 2. Give it a name and an icon

Put a picture for the icon, `icon.svg` or a square `icon.png` of 1024x1024, into `public`. If you have none at hand, take the one that came with the project:

```sh
cp public/favicon.svg public/icon.svg
```

Write the name of the app into the `<title>` of `index.html`:

```html
<title>Notes</title>
```

That is all it takes, as in [`@okeru/pwa`](../pwa/first-app.md). A manifest is only needed [for more](install.md#what-the-build-has-to-have).

## 3. Write the page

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
  document.title = `${notes.length} notes`;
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

This is an ordinary web page. `document.title` becomes the title of the window.

To see it while you write:

```sh
bunx @okeru/webview dev --id io.example.notes
```

The page opens in its window, and changes [as you save](developing.md).

## 4. Open it in its window

```sh
bun run build
bunx @okeru/webview --id io.example.notes
```

Now open what is in `native`: `Notes.app` on macOS, `notes.exe` on Windows, and the program `notes` on Linux. Write a note, press Enter, and close the window. When you open the app again, the note is there, and the window is where it was.

After you changed the page, run both commands again. `native` is written anew each time.

> [!IMPORTANT]
> The page connects to no server until you write it down. If your app calls an API, or loads fonts, scripts or pictures from another site, add those to [`connect`](connect.md).

## 5. Make an installer

```sh
bunx @okeru/webview installer native
```

On Windows, this needs [NSIS](https://nsis.sourceforge.io) 3. The installer is in `release`: a `.dmg`, a `-setup.exe` or a `.deb`.

Others get a warning, or cannot open the app, as long as it is not [signed](signing.md).

Next: [open and save files](files.md), [add menus](menus.md), or [test the app](testing.md).
