/** Safari plays a video or a sound only when a request for a part of it is answered with that part. */
export async function part(request: Request, answer: Response): Promise<Response> {
  const range = /^bytes=(\d*)-(\d*)$/u.exec(request.headers.get('range') ?? '');
  if (range === null) return answer;
  const body = await answer.blob();
  const [, first = '', last = ''] = range;
  if (first === '' && last === '') return answer;
  const start = first === '' ? Math.max(0, body.size - Number(last)) : Number(first);
  const end = first === '' || last === '' ? body.size - 1 : Math.min(Number(last), body.size - 1);
  const headers = new Headers(answer.headers);
  if (start > end) {
    headers.set('content-range', `bytes */${String(body.size)}`);
    return new Response(null, { status: 416, headers });
  }
  headers.set('content-range', `bytes ${String(start)}-${String(end)}/${String(body.size)}`);
  headers.set('content-length', String(end - start + 1));
  return new Response(body.slice(start, end + 1), { status: 206, headers });
}
