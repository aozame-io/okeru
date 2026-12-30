import { afterEach, describe, expect, test } from 'bun:test';

import { createPush, type PushDevice } from '../src/push';
import { encode, fromText, joined, toText } from '../src/push/bytes';
import { encrypt } from '../src/push/encrypt';
import { makeKey, pointOf } from '../src/push/key';

const CURVE = { name: 'ECDH', namedCurve: 'P-256' };
const bytes = (text: string, length: number): Uint8Array<ArrayBuffer> => {
  const found = fromText(text, length);
  if (found === undefined) throw new Error(text);
  return found;
};

/** ブラウザの代わり。宛先を渡し、届いたものを読む */
async function browser(endpoint: string) {
  const { publicKey, privateKey } = await crypto.subtle.generateKey(CURVE, true, ['deriveBits']);
  const open = new Uint8Array(await crypto.subtle.exportKey('raw', publicKey));
  const secret = crypto.getRandomValues(new Uint8Array(16));
  const derive = async (
    from: Uint8Array<ArrayBuffer>,
    salt: Uint8Array<ArrayBuffer>,
    info: Uint8Array<ArrayBuffer>,
    bits: number,
  ): Promise<ArrayBuffer> => {
    const key = await crypto.subtle.importKey('raw', from, 'HKDF', false, ['deriveBits']);
    return crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, key, bits);
  };
  const device: PushDevice = {
    endpoint,
    keys: { p256dh: toText(open), auth: toText(secret) },
  };
  const read = async (body: Uint8Array<ArrayBuffer>): Promise<unknown> => {
    const salt = body.slice(0, 16);
    const sender = body.slice(21, 86);
    const shared = await crypto.subtle.deriveBits(
      {
        name: 'ECDH',
        public: await crypto.subtle.importKey('jwk', pointOf(sender), CURVE, false, []),
      },
      privateKey,
      256,
    );
    const mixed = new Uint8Array(
      await derive(
        new Uint8Array(shared),
        secret,
        joined(encode('WebPush: info\0'), open, sender),
        256,
      ),
    );
    const key = await crypto.subtle.importKey(
      'raw',
      await derive(mixed, salt, encode('Content-Encoding: aes128gcm\0'), 128),
      'AES-GCM',
      false,
      ['decrypt'],
    );
    const iv = await derive(mixed, salt, encode('Content-Encoding: nonce\0'), 96);
    const text = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, body.slice(86));
    // 終わりの印の 1 バイトを除く
    return JSON.parse(new TextDecoder().decode(text.slice(0, -1)));
  };
  return { device, read };
}

const real = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = real;
});
/** プッシュのサービスの代わり */
function service(status: (url: string) => number): Request[] {
  const came: Request[] = [];
  globalThis.fetch = Object.assign(
    (given: string | URL | Request, init?: RequestInit) => {
      const request = new Request(given, init);
      const { url } = request;
      came.push(request);
      return Promise.resolve(
        new Response(status(url) === 201 ? null : 'だめ', { status: status(url) }),
      );
    },
    { preconnect: real.preconnect },
  );
  return came;
}

const site = 'https://app.example.com';
const ask = (method: string, body?: unknown, type = 'application/json'): Request =>
  new Request(`${site}/okeru-push`, {
    method,
    headers: { 'content-type': type },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });

test('RFC 8291 の付録の例と、1 バイトも違わない', async () => {
  const open = bytes(
    'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4',
    65,
  );
  const own = bytes(
    'BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8',
    65,
  );
  const d = 'yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw';
  const pair = {
    publicKey: await crypto.subtle.importKey('raw', own, CURVE, true, []),
    privateKey: await crypto.subtle.importKey('jwk', { ...pointOf(own), d }, CURVE, false, [
      'deriveBits',
    ]),
  };
  const made = await encrypt(
    encode('When I grow up, I want to be a watermelon'),
    { open, secret: bytes('BTBZMqHH6r4Tts7J_aSIgg', 16) },
    { pair, salt: bytes('DGv6ra1nlYgDCS1FRnbzlw', 16) },
  );
  expect(toText(made)).toBe(
    'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN',
  );
});

describe('送る', () => {
  test('ブラウザだけが読める形で送り、誰が送ったかを署名で示す', async () => {
    const { device, read } = await browser('https://fcm.googleapis.com/fcm/send/a');
    const came = service(() => 201);
    const key = await makeKey();
    const push = createPush({ key, site });
    const result = await push.send([device], {
      title: '届いた',
      body: 'なかみ',
      open: '/inbox',
      badge: 2,
      buttons: [{ title: '読む', open: '/inbox/1' }],
      urgent: true,
      hours: 1,
    });
    expect(result).toEqual({ sent: 1, gone: [], failed: [] });
    const [request] = came;
    if (request === undefined) throw new Error('送っていない');
    expect(await read(new Uint8Array(await request.arrayBuffer()))).toEqual({
      web_push: 8030,
      notification: {
        title: '届いた',
        body: 'なかみ',
        navigate: `${site}/inbox`,
        app_badge: 2,
        actions: [{ action: '0', title: '読む', navigate: `${site}/inbox/1` }],
      },
    });
    expect(request.headers.get('ttl')).toBe('3600');
    expect(request.headers.get('urgency')).toBe('high');
    const [, token = '', open = ''] =
      /^vapid t=(.+), k=(.+)$/u.exec(request.headers.get('authorization') ?? '') ?? [];
    expect(key.startsWith(`${open}.`)).toBe(true);
    const [head = '', said = '', signature = ''] = token.split('.');
    const verifying = { name: 'ECDSA', namedCurve: 'P-256' };
    const checked = await crypto.subtle.verify(
      { name: 'ECDSA', hash: 'SHA-256' },
      await crypto.subtle.importKey('jwk', pointOf(bytes(open, 65)), verifying, false, ['verify']),
      bytes(signature, 64),
      encode(`${head}.${said}`),
    );
    expect(checked).toBe(true);
    expect(JSON.parse(atob(said))).toMatchObject({ aud: 'https://fcm.googleapis.com', sub: site });
  });

  test('無くなった端末は remove に渡し、ほかの失敗は残す。知らない所へは送らない', async () => {
    const at = (name: string) => browser(`https://updates.push.services.mozilla.com/${name}`);
    const [ok, gone, busy] = await Promise.all([at('ok'), at('gone'), at('busy')]);
    const inside = { ...ok.device, endpoint: 'http://169.254.169.254/latest' };
    const came = service((url) => (url.endsWith('ok') ? 201 : url.endsWith('gone') ? 410 : 429));
    const removed: unknown[] = [];
    const push = createPush<string>({
      key: await makeKey(),
      site,
      remove: (endpoint, who) => removed.push([endpoint, who]),
    });
    const result = await push.send([ok.device, gone.device, busy.device, inside], { title: 'a' });
    expect(result).toEqual({
      sent: 1,
      gone: [gone.device.endpoint],
      failed: [
        { device: busy.device, reason: '429 だめ' },
        { device: inside, reason: 'this is no device of a push service' },
      ],
    });
    expect(removed).toEqual([[gone.device.endpoint, undefined]]);
    expect(came).toHaveLength(3);
  });

  test('長すぎるもの・題名の無いもの・鍵の間違いは、送る前に分かる', async () => {
    const key = await makeKey();
    const send = (message: { title: string; body?: string }, given: string | undefined = key) =>
      createPush({ key: given, site }).send([], message);
    await expect(send({ title: 'a', body: 'あ'.repeat(1400) })).rejects.toThrow('3993');
    await expect(send({ title: '' })).rejects.toThrow('title');
    await expect(createPush({ key: undefined, site }).send([], { title: 'a' })).rejects.toThrow(
      'okeru push-key',
    );
    await expect(send({ title: 'a' }, 'abc')).rejects.toThrow('okeru push-key');
    expect(() => createPush({ key, site: 'app.example.com' })).toThrow('site');
  });
});

describe('ページに答える', () => {
  test('公開鍵だけを渡し、端末を save と remove に渡す', async () => {
    const key = await makeKey();
    const log: unknown[] = [];
    const push = createPush<string>({
      key,
      site,
      save: (device, who) => log.push([device, who]),
      remove: (endpoint, who) => log.push([endpoint, who]),
    });
    const given = await push.answer(ask('GET'), 'aoki');
    expect(await given.json()).toEqual({ key: key.split('.')[0] });
    const { device } = await browser('https://web.push.apple.com/a');
    const saved = await push.answer(ask('POST', { ...device, expirationTime: null }), 'aoki');
    expect(saved.status).toBe(204);
    await push.answer(ask('DELETE', device), 'aoki');
    expect(log).toEqual([
      [device, 'aoki'],
      [device.endpoint, 'aoki'],
    ]);
  });

  test('おかしなものは残さない', async () => {
    let saved = 0;
    const push = createPush({
      key: await makeKey(),
      site,
      save: () => {
        saved += 1;
      },
    });
    const { device } = await browser('https://web.push.apple.com/a');
    const status = async (request: Request): Promise<number> => {
      const answer = await push.answer(request);
      return answer.status;
    };
    const wrong = [
      'http://web.push.apple.com/a',
      'https://web.push.apple.com.example.com/a',
      'https://web.push.apple.com:8080/a',
      'https://localhost/a',
    ];
    expect(
      await Promise.all(wrong.map((endpoint) => status(ask('POST', { ...device, endpoint })))),
    ).toEqual([400, 400, 400, 400]);
    expect(await status(ask('POST', { ...device, keys: { p256dh: 'a', auth: 'b' } }))).toBe(400);
    expect(await status(ask('POST', device, 'text/plain'))).toBe(415);
    expect(await status(ask('POST', { ...device, more: 'a'.repeat(9000) }))).toBe(413);
    expect(await status(ask('PUT', device))).toBe(405);
    expect(saved).toBe(0);
  });
});
