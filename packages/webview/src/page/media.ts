/** What the web view of Linux does otherwise than the browsers, when a page wants the camera or the microphone. */

/** Any would do: it is only what WebKit wants to know. Every microphone can have it, for the system converts the sound. */
const RATE = 48_000;

/**
 * Without a rate, WebKit records the microphone with one of 0, and the recording is empty (seen in WebKitGTK 2.52). It is only a wish,
 * so it refuses nothing.
 */
const withRate = (wanted: MediaStreamConstraints): MediaStreamConstraints => {
  const { audio } = wanted;
  if (audio === undefined || audio === false) return wanted;
  return { ...wanted, audio: { sampleRate: RATE, ...(audio === true ? {} : audio) } };
};

type Asked = MediaDevices['getUserMedia'];
/** `getUserMedia()` that asks `own`, the one of the web view. */
export const getUserMediaOfLinux = (own: Asked): Asked =>
  async function getUserMedia(this: MediaDevices, wanted = {}) {
    const { audio, video } = wanted;
    try {
      return await own.call(this, withRate(wanted));
    } catch (error) {
      // It says that of a computer that has none, where all others say this
      if (!(error instanceof Error && error.name === 'OverconstrainedError')) throw error;
      const devices = await this.enumerateDevices();
      const isThere = (kind: MediaDeviceKind): boolean => devices.some((one) => one.kind === kind);
      const lacks =
        (Boolean(audio) && !isThere('audioinput')) || (Boolean(video) && !isThere('videoinput'));
      throw lacks ? new DOMException('there is no such device', 'NotFoundError') : error;
    }
  };
