/** Safari before 16.4 has it only under these names, and does not say how it went. */
type Older = {
  webkitFullscreenElement?: Element | null;
  webkitExitFullscreen?: () => void;
};
type OlderElement = { webkitRequestFullscreen?: () => void };

/** Waits for the older Safari, which only says by an event that something changed. */
function changed(start: () => void): Promise<boolean> {
  return new Promise((resolve) => {
    const end = (did: boolean) => (): void => {
      clearTimeout(timer);
      document.removeEventListener('webkitfullscreenchange', yes);
      document.removeEventListener('webkitfullscreenerror', no);
      resolve(did);
    };
    const yes = end(true);
    const no = end(false);
    // Longer than the page takes to grow
    const timer = setTimeout(no, 3000);
    document.addEventListener('webkitfullscreenchange', yes);
    document.addEventListener('webkitfullscreenerror', no);
    start();
  });
}

async function worked(task: Promise<void>): Promise<boolean> {
  try {
    await task;
    return true;
  } catch {
    return false;
  }
}

/**
 * Shows the page over the whole screen, or ends that. Call it when somebody clicks: browsers refuse it otherwise. The
 * answer is how the page is shown now, 'refused' when the browser did not do it, or 'unsupported', as on an iPhone.
 */
export async function toggleFullscreen(): Promise<'on' | 'off' | 'refused' | 'unsupported'> {
  if (typeof document === 'undefined') return 'unsupported';
  // The types say that every browser has these
  const page: Partial<Pick<Document, 'exitFullscreen' | 'fullscreenElement'>> & Older = document;
  const root: Partial<Pick<Element, 'requestFullscreen'>> & OlderElement = document.documentElement;
  if ((page.fullscreenElement ?? page.webkitFullscreenElement ?? null) !== null) {
    const left =
      page.exitFullscreen === undefined
        ? await changed(() => page.webkitExitFullscreen?.())
        : await worked(page.exitFullscreen());
    return left ? 'off' : 'refused';
  }
  if (root.requestFullscreen !== undefined) {
    return (await worked(root.requestFullscreen())) ? 'on' : 'refused';
  }
  if (root.webkitRequestFullscreen === undefined) return 'unsupported';
  return (await changed(() => root.webkitRequestFullscreen?.())) ? 'on' : 'refused';
}
