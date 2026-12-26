declare const PASS: string;
/** Whether the window is one of a Mac, whose web view leaves out more than the others. */
declare const IS_MAC: boolean;
export const isMac = IS_MAC;

const HEADERS = { 'x-okeru': PASS };

/** One of the questions that the window knows (`host/src/asked.rs`). */
export async function ask(name: string, body?: BodyInit): Promise<Response> {
  const answer = await fetch(`/~okeru/${name}`, {
    method: 'POST',
    headers: HEADERS,
    body: body ?? '',
  });
  if (answer.ok) return answer;
  const kind = { 403: 'NotAllowedError', 404: 'NotFoundError' }[answer.status];
  throw new DOMException(await answer.text(), kind ?? 'InvalidStateError');
}
/** The page stands still until the window has answered, as `alert` wants it. */
export function askAndWait(name: string, body: string): string {
  const request = new XMLHttpRequest();
  request.open('POST', `/~okeru/${name}`, false);
  Object.entries(HEADERS).forEach(([header, value]) => request.setRequestHeader(header, value));
  request.send(body);
  return request.responseText;
}
