/** 端末の試験（device.ts）で、画面（sample/main.ts）と話すサーバー。このパソコンで動かす */
export const PORT = 4815;
const FILE = { 'content-type': 'application/zip', 'content-disposition': 'attachment' };

// 画面から届いたもの。まだ聞いていない答えも、届いた順にためる
export const heard = new Map<string, string[]>();
/** 次に画面にしてもらうこと */
export const page = { next: '' };
export const server = Bun.serve({
  port: PORT,
  async fetch(request) {
    const name = new URL(request.url).pathname.slice(1);
    const headers = { 'access-control-allow-origin': '*' };
    if (name === 'next') {
      const what = page.next;
      page.next = '';
      return new Response(what, { headers });
    }
    // サービスがログインの終わりにすること。close は、人が途中で閉じるほう
    if (name === 'signIn')
      return new Response(null, {
        status: 302,
        headers: { location: 'io.example.okeru-sample://signed-in?code=a%20b' },
      });
    if (name === 'close')
      return new Response('<p>Sign in', { headers: { 'content-type': 'text/html' } });
    if (name === 'file.zip') return new Response('a file', { headers: FILE });
    heard.set(name, [...(heard.get(name) ?? []), await request.text()]);
    return new Response('', { headers });
  },
});
