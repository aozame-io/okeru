declare const PASS: string;
/** What the app calls this window (`AppWindow` in `windows.ts`). */
declare const WINDOW: string;
export const ownId = WINDOW;
/** As Rust calls it. The web views leave out different things. */
declare const SYSTEM: 'linux' | 'macos' | 'windows';
export const system = SYSTEM;
/** What the maker of the app has said that it uses (`Allowed` in `../about.ts`). */
declare const ALLOWED: readonly string[];
export const isAllowed = (name: string): boolean => ALLOWED.includes(name);

const HEADERS = { 'x-okeru': PASS };

const KINDS: Partial<Record<number, string>> = {
  403: 'NotAllowedError',
  404: 'NotFoundError',
  // Only who writes a file is told so, and asks the person
  412: 'AbortError',
  409: 'TypeMismatchError',
  // What the page has read is not there any more
  410: 'VersionError',
  422: 'InvalidModificationError',
  501: 'NotSupportedError',
};
/** One of the questions that the window knows (`host/src/asked.rs`). */
export async function ask(name: string, body?: BodyInit): Promise<Response> {
  const answer = await fetch(`/~okeru/${name}`, {
    method: 'POST',
    headers: HEADERS,
    body: body ?? '',
  });
  if (answer.ok) return answer;
  const text = await answer.text();
  if (answer.status === 400) throw new TypeError(text);
  throw new DOMException(text, KINDS[answer.status] ?? 'InvalidStateError');
}
/** The page stands still until the window has answered, as `alert` wants it. */
export function askAndWait(name: string, body: string): string {
  const request = new XMLHttpRequest();
  request.open('POST', `/~okeru/${name}`, false);
  Object.entries(HEADERS).forEach(([header, value]) => request.setRequestHeader(header, value));
  request.send(body);
  return request.responseText;
}
