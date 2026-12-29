declare const PASS: string;
/** As Rust calls it. The web views leave out different things. */
declare const SYSTEM: 'linux' | 'macos' | 'windows';
export const system = SYSTEM;
/** What the maker of the app has said that it uses (`Allowed` in `../about.ts`). */
declare const ALLOWED: readonly string[];
export const isAllowed = (name: string): boolean => ALLOWED.includes(name);

/** In full, for a `<base>` that gets into the page would send all else to another site, with the word in it. */
const whole = (name: string): string => new URL(`/~okeru/${name}`, location.href).href;
const HEADERS = { 'x-okeru': PASS };

const KINDS: Partial<Record<number, string>> = {
  403: 'NotAllowedError',
  404: 'NotFoundError',
  409: 'TypeMismatchError',
  422: 'InvalidModificationError',
};
/** One of the questions that the window knows (`host/src/asked.rs`). */
export async function ask(name: string, body?: BodyInit): Promise<Response> {
  const answer = await fetch(whole(name), {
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
  request.open('POST', whole(name), false);
  Object.entries(HEADERS).forEach(([header, value]) => request.setRequestHeader(header, value));
  request.send(body);
  return request.responseText;
}
