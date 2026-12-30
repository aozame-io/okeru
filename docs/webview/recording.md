# Record pictures and sound

The camera, the microphone and the screen are used as in a browser: `getUserMedia()`, `getDisplayMedia()` and `MediaRecorder`. There is nothing of okeru to learn. The app only has to say what it uses:

```sh
bunx @okeru/webview dist --id io.example.app --allow "camera=To record you" --allow "microphone=To record your voice"
```

## Record and save

This records the camera with sound until the button is pressed again, and then asks where to save the film:

```html
<button id="record">Record</button>
```

```ts
const button = document.querySelector<HTMLButtonElement>('#record')!;
let recorder: MediaRecorder | undefined;

button.addEventListener('click', async () => {
  if (recorder?.state === 'recording') {
    recorder.stop();
    return;
  }
  const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
  const parts: Blob[] = [];
  const film = new MediaRecorder(stream, { mimeType: 'video/mp4' });
  recorder = film;
  film.addEventListener('dataavailable', ({ data }) => parts.push(data));
  film.addEventListener('stop', () => {
    stream.getTracks().forEach((track) => track.stop());
    button.textContent = 'Record';
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob(parts, { type: film.mimeType }));
    link.download = 'film.mp4';
    link.click();
  });
  film.start();
  button.textContent = 'Stop';
});
```

- Without `track.stop()` the camera stays on after the recording
- **Only the sound:** ask for `{ audio: true }`, record it as `audio/mp4`, and call the file `sound.m4a`
- **The screen:** take `getDisplayMedia({ video: true })` instead, and add `--allow screen`. The person chooses what is recorded. It has to be called when something is clicked or a key is pressed
- **Show what is recorded:** `video.srcObject = stream`, with `muted` and `autoplay` on the `<video>`

`video/mp4` and `audio/mp4` are the types to use for all three systems. If you want another one, ask `MediaRecorder.isTypeSupported()` first.

What is inside of a `video/mp4` depends on the system. In our tests it was H.264 with AAC on macOS, and VP9 with Opus on Windows. If the file goes to another app or to a server, check that it can read an MP4 with VP9 and Opus too. `film.mimeType` says after the recording what was used.

## When it does not work

`getUserMedia()` and `getDisplayMedia()` say why with the `name` of the error:

| `name`            | Why                                                                        | What to do                               |
| ----------------- | -------------------------------------------------------------------------- | ---------------------------------------- |
| `NotAllowedError` | The person or the system refused it, or the app was made without `--allow` | Say where the settings of the system are |
| `NotFoundError`   | The computer has no camera or no microphone                                | Offer to go on without it                |

An app that was made without `--allow` never gets the camera, the microphone or the screen, also not when the person would agree.

## On Linux

Recording needs plugins of GStreamer, which Ubuntu does not install by itself. A `.deb` from [`okeru-webview installer`](installer.md) names them, and `apt` installs them with the app. If you hand the app out in another way, tell the people who use it:

```sh
sudo apt install gstreamer1.0-plugins-bad gstreamer1.0-pipewire
```

Without them `MediaRecorder.isTypeSupported('video/mp4')` is `false`. This is also different with WebKitGTK 2.52, the web view on Ubuntu 24.04:

- A recording of less than a second is empty, and of a longer one the last second may be missing. Let it run a little longer
- The file may say a wrong length. Players still play all of it
- For the screen, the desktop has to have a portal that shares it, as GNOME and KDE have, and a graphics card. When the desktop is slow to answer, it fails with `OverconstrainedError`. Let the person try again

## What has been tried

A test records with the window itself, saves the file, and compares what is in it. It does not use real devices: no computer in CI has any.

| System         | What has been tried                                                                                                                                                                                                                |
| -------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Linux (x64)    | The camera and the microphone, with stand-ins from the system. Picture and sound, recording, saving, being refused without `--allow`, a computer without devices. Of the screen, only that it is given or refused, not its picture |
| macOS, Windows | The camera and the microphone that the web view has for tests. Picture and sound, recording, saving, recording the screen, being refused without `--allow`. On Windows also a computer without devices                             |

**Not tried yet:** a real camera, a real microphone, what macOS and Windows ask the person, and the person choosing the screen to share.
