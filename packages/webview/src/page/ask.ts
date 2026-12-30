declare const PASS: string;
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
  409: 'TypeMismatchError',
  422: 'InvalidModificationError',
};
const TRIES = 5;
let count = 0;
/** Each question has one of its own, by which the window does nothing twice (`Once` in `host/src/asked.rs`). */
function next(): string {
  count += 1;
  return `${String(performance.timeOrigin)}-${String(count)}`;
}
/**
 * The web view of Windows does not pass on everything while a window opens. Then the window has heard nothing of it, and
 * the page asks once more.
 */
async function send(address: string, init: RequestInit, tries: number): Promise<Response> {
  try {
    return await fetch(address, init);
  } catch (error) {
    if (system !== 'windows' || tries <= 1) throw error;
  }
  await new Promise((resolve) => {
    setTimeout(resolve, 20);
  });
  return send(address, init, tries - 1);
}
/** One of the questions that the window knows (`host/src/asked.rs`). */
export async function ask(name: string, body?: BodyInit): Promise<Response> {
  const headers = { ...HEADERS, 'x-okeru-number': next() };
  const init = { method: 'POST', headers, body: body ?? '' };
  const answer = await send(`/~okeru/${name}`, init, TRIES);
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
