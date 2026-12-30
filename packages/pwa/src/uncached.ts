/** While the app is being made: a browser asks each time for what is made of Rust. */

/** The part of Vite that is used here. */
export type Answering = {
  middlewares: {
    use: (
      heard: (request: { url?: string | undefined }, response: unknown, next: () => void) => void,
    ) => void;
  };
};

const MADE = /\/node_modules\/@okeru\/(?:helper|wasm)\//u;

/**
 * Vite puts `?v=` behind what is in node_modules, and says of such an address that it never changes. Chromium and
 * WebView2 then show the one of before, also after a reload.
 */
export function uncached({ middlewares }: Answering): void {
  middlewares.use((request, _, next) => {
    const { url } = request;
    if (url !== undefined && MADE.test(url))
      request.url = url.replace(/([?&])v=[^&]*&?/u, '$1').replace(/[?&]$/u, '');
    next();
  });
}
