/** Looks at an app where it is served: what a host does to it is not to be seen in the folder. */
import { tagsIn } from '../../../core/src/app/head';
import { manifestFrom } from '../../../core/src/model/manifest';
import { jsonIn } from '../../../core/src/model/read';
import type { BuildFile, WrittenBuild } from '../build/model/buildFile';
import { buildIn, files, type Finding, isOf, mistake, some, warning } from './finding';
import { mocksOnSite } from './mocks';

const HOUR = 3600;

/** Past the caches in between, as the service worker asks. */
const ask = (url: URL | string, redirect: 'follow' | 'manual' = 'follow'): Promise<Response> =>
  fetch(url, {
    redirect,
    headers: { 'cache-control': 'no-cache' },
    signal: AbortSignal.timeout(30_000),
  });

const isHere = (hostname: string): boolean =>
  /^(?:(?:.+\.)?localhost|127(?:\.\d+){3}|\[::1\])$/u.test(hostname);

/** Whether a Content-Security-Policy lets something of the app's own site through. In doubt it does. */
function allows(policy: string, names: readonly string[], url: URL): boolean {
  const rules = new Map(
    policy
      .toLowerCase()
      .split(';')
      .map((rule) => rule.trim().split(/\s+/u))
      .map(([name = '', ...sources]) => [name, sources]),
  );
  const sources = names.map((name) => rules.get(name)).find((found) => found !== undefined);
  if (sources === undefined) return true;
  return sources.some(
    (source) =>
      source === '*' ||
      source === "'self'" ||
      source === url.protocol ||
      source === "'strict-dynamic'" ||
      source.startsWith("'nonce-") ||
      source.includes(url.hostname) ||
      (source.includes('*.') && url.hostname.endsWith(source.slice(source.indexOf('*.') + 1))),
  );
}

const policiesOf = ({ headers }: Response): string[] =>
  (headers.get('content-security-policy') ?? '').split(',');

type Rule = { names: readonly string[]; what: string };
const RULES: readonly Rule[] = [
  {
    names: ['worker-src', 'child-src', 'script-src', 'default-src'],
    what: 'the service worker, so nothing works without a network',
  },
  {
    names: ['manifest-src', 'default-src'],
    what: 'the manifest, so the app cannot be installed',
  },
];
const FETCHES: Rule = {
  names: ['connect-src', 'default-src'],
  what: 'what the service worker fetches, so it keeps nothing',
};

const checkPolicies = (policies: readonly string[], rules: readonly Rule[], url: URL): Finding[] =>
  rules
    .filter(({ names }) => !policies.every((policy) => allows(policy, names, url)))
    .map(({ names: [name = ''], what }) =>
      mistake(
        `the Content-Security-Policy of ${url.pathname} stops ${what}`,
        `Add ${name} 'self' to the policy`,
      ),
    );

async function checkManifest(url: URL): Promise<Finding[]> {
  const answer = await ask(url);
  const upload = 'Upload it with the rest of the build, or correct the link in the page';
  if (!answer.ok) {
    return [
      mistake(
        `the manifest ${url.pathname} answered ${String(answer.status)}, so the app cannot be installed`,
        upload,
      ),
    ];
  }
  try {
    const { manifest, notes } = manifestFrom(jsonIn(await answer.text()));
    return manifest === undefined
      ? [
          mistake(
            `the manifest ${url.pathname} holds no object, so the app cannot be installed`,
            upload,
          ),
        ]
      : notes.map((note) =>
          warning(`${note}. Browsers leave it out too`, 'Correct it, build again, and upload that'),
        );
  } catch {
    return [
      mistake(
        `the manifest ${url.pathname} is not JSON, so the app cannot be installed. Many hosts answer with a page for a file that is not there`,
        upload,
      ),
    ];
  }
}

type State = 'right' | 'changed' | 'missing';

/** Asks as the worker does: a page by each of its names, and a page in place of another file is not the file. */
async function stateOf({ path, asked = [], hash, later }: BuildFile, worker: URL): Promise<State> {
  const states = await Promise.all(
    [...new Set([path, ...asked])].map(async (name): Promise<State> => {
      try {
        const answer = await ask(new URL(name, worker));
        const isPage = /text\/html/iu.test(answer.headers.get('content-type') ?? '');
        if (!answer.ok || later === true) {
          await answer.body?.cancel();
          return answer.ok && !isPage ? 'right' : 'missing';
        }
        if (isOf(new Uint8Array(await answer.arrayBuffer()), hash)) return 'right';
        return isPage && asked.length === 0 ? 'missing' : 'changed';
      } catch {
        return 'missing';
      }
    }),
  );
  return (['right', 'changed'] as const).find((state) => states.includes(state)) ?? 'missing';
}

async function checkFiles(build: WrittenBuild, worker: URL): Promise<Finding[]> {
  const waiting = [...build.files];
  const states: Record<State, string[]> = { right: [], changed: [], missing: [] };
  const next = async (): Promise<void> => {
    const file = waiting.pop();
    if (file === undefined) return;
    states[await stateOf(file, worker)].push(new URL(file.path, worker).pathname);
    await next();
  };
  await Promise.all(Array.from({ length: 6 }, next));
  const { changed, missing } = states;
  return [
    ...(missing.length === 0
      ? []
      : [
          mistake(
            `${files(missing.length)} the service worker keeps did not come: ${some(missing.toSorted())}. It keeps nothing until all of them do, so the app does not open without a network`,
            'Upload the whole build. If the host never serves such a file, leave it out with `leaveOut`',
          ),
        ]),
    ...(changed.length === 0
      ? []
      : [
          warning(
            `${files(changed.length)} came in another form than the build wrote: ${some(changed.toSorted())}`,
            'Upload the whole build again. If it stays, the host changes files on their way (puts a script into pages, makes files smaller): turn that off',
          ),
        ]),
  ];
}

/** Browsers ask past their own cache for it, so this is about a CDN in between. */
function checkAge(name: string, cacheControl: string): Finding[] {
  if (/\b(?:no-cache|no-store|private)\b/iu.test(cacheControl)) return [];
  const age =
    /\bs-maxage=(\d+)/iu.exec(cacheControl)?.[1] ??
    /\bmax-age=(\d+)/iu.exec(cacheControl)?.[1] ??
    '0';
  return Number(age) <= HOUR
    ? []
    : [
        warning(
          `${name} is served with \`Cache-Control: ${cacheControl}\`, so a CDN may go on giving the old one after you publish`,
          `Have ${name} served with \`Cache-Control: no-cache\``,
        ),
      ];
}

async function checkWorker(url: URL): Promise<Finding[]> {
  const name = url.pathname;
  const answer = await ask(url, 'manual');
  if (answer.status >= 300 && answer.status < 400) {
    return [
      mistake(
        `${name} is redirected to ${answer.headers.get('location') ?? 'another address'}, and browsers refuse a service worker that is`,
        'Have the host serve it at its own address',
      ),
    ];
  }
  const type = answer.headers.get('content-type') ?? '';
  if (!answer.ok || /text\/html/iu.test(type)) {
    return [
      mistake(
        `there is no service worker at ${name}${answer.ok ? ', where the host answers with a page' : ` (${String(answer.status)})`}, so nothing works without a network`,
        'Upload it with the rest of the build. `okeru doctor` in the folder of the project says whether the build makes it. If it has another name, say it with --worker',
      ),
    ];
  }
  if (!/(?:java|ecma)script/iu.test(type)) {
    return [
      mistake(
        `${name} is served as ${type === '' ? 'nothing in particular' : type}, and browsers refuse it`,
        'Have the host serve it as text/javascript',
      ),
    ];
  }
  const build = buildIn(await answer.text());
  if (build === 'cleanup') {
    return [
      warning(
        `${name} is the one of \`okeru clean\`, which takes okeru out of the browsers of everyone who comes`,
        'Build again, and upload that. If you mean to take okeru out, leave it as it is',
      ),
    ];
  }
  if (build === undefined) {
    return [
      mistake(
        `${name} was not written by okeru`,
        'Take out what else writes a service worker, build again, and upload that',
      ),
    ];
  }
  return [
    ...checkAge(name, answer.headers.get('cache-control') ?? ''),
    ...checkPolicies(policiesOf(answer), [FETCHES], url),
    ...(await checkFiles(build, url)),
  ];
}

async function openPage(address: string): Promise<Response> {
  let answer: Response;
  try {
    answer = await ask(address);
  } catch (error) {
    throw new Error(`okeru: ${address} did not answer`, { cause: error });
  }
  if (!answer.ok) throw new Error(`okeru: ${address} answered ${String(answer.status)}`);
  return answer;
}

export async function checkSite(address: string, workerName: string): Promise<Finding[]> {
  const answer = await openPage(address);
  const page = new URL(answer.url);
  const tags = tagsIn(await answer.text());
  const href = tags.find(({ rel = '' }) => /\bmanifest\b/iu.test(rel))?.['href'];
  const manifest = href === undefined ? undefined : new URL(href, page);
  // As startPwa() does it
  const besides = manifest?.origin === page.origin ? manifest : new URL('/', page);
  const worker = new URL(workerName, besides);
  const folder = new URL('./', worker).pathname;
  const policies = [
    ...policiesOf(answer),
    ...tags
      .filter((tag) => tag['http-equiv']?.toLowerCase() === 'content-security-policy')
      .map(({ content = '' }) => content),
  ];
  const [ofManifest, ofWorker, ofMocks] = await Promise.all([
    manifest === undefined ? [] : checkManifest(manifest),
    checkWorker(worker),
    isHere(page.hostname) ? [] : mocksOnSite(worker, ask),
  ]);
  return [
    ...(page.protocol === 'https:' || isHere(page.hostname)
      ? []
      : [
          mistake(
            'the page is not served with HTTPS, without which browsers allow neither installing nor a service worker',
            'Turn on HTTPS at the host, and redirect http:// to it',
          ),
        ]),
    ...(manifest === undefined
      ? [
          mistake(
            'the page links no manifest, so the app cannot be installed',
            'With hono, use okeru() of @okeru/pwa/hono. If another server draws the page, put <link rel="manifest" href="/manifest.webmanifest" crossorigin="use-credentials"> into its head',
          ),
        ]
      : []),
    ...(page.pathname.startsWith(folder)
      ? []
      : [
          mistake(
            `${page.pathname} is outside ${folder}, the folder of the service worker, so it does not open without a network`,
            `Serve the app inside ${folder}, or redirect to it`,
          ),
        ]),
    ...checkPolicies(policies, RULES, page),
    ...ofManifest,
    ...ofWorker,
    ...ofMocks,
  ];
}
