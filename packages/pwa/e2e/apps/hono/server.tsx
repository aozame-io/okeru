// サーバーで描く hono。画面は ssrclient.js（名前にハッシュが無い）で動く
import { Hono } from 'hono';
const app = new Hono();
app.get('/', (c) =>
  c.html(
    <html>
      <head>
        <link rel="manifest" href="/manifest.webmanifest" />
      </head>
      <body>
        <h1>hono ssr</h1>
        <p id="s"></p>
        <button>late</button>
        <i></i>
        <script type="module" src="/ssrclient.js"></script>
      </body>
    </html>,
  ),
);
app.get('/api/time', (c) => c.json({ now: Date.now() }));
app.get('/*', async (c) => {
  const f = Bun.file('./ssr' + c.req.path);
  return (await f.exists()) ? new Response(f) : c.notFound();
});
export default { port: Number(process.env.PORT), fetch: app.fetch };
