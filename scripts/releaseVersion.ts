/**
 * 版の形と進み方の決まり（scripts/release.ts から使う。試験は tests/releaseVersion.test.ts）。
 * 入出力を持たない計算だけをここに置く。
 */

/** npm に最初に出す版（soroe は 0.0.1 から始めた。版の決まりの違いはここだけ） */
const FIRST_VERSION = '0.1.0-alpha.1';

/** 出してよい版の形。x.y.z か、プレリリースの x.y.z-alpha.N / -beta.N / -rc.N */
export const VERSION_RE = /^\d+\.\d+\.\d+(?:-(?:alpha|beta|rc)\.\d+)?$/u;

const STAGES = ['alpha', 'beta', 'rc'] as const;
/** 正式版の段。同じ x.y.z なら alpha(0) < beta(1) < rc(2) < 正式版(3) */
const FINAL = STAGES.length;

/** プレリリースの番号は 1 から始める（alpha.1・beta.1・rc.1） */
const FIRST = 1;

/** 版を分けたもの。stage は alpha=0・beta=1・rc=2・正式版=3、n はプレリリースの番号（正式版は 0） */
export type Parsed = { x: number; y: number; z: number; stage: number; n: number };

/** 版を (x y z 段 N) に分ける。知らない段は正式版と同じ扱い（VERSION_RE で先に弾く） */
export function parse(version: string): Parsed {
  const dash = version.indexOf('-');
  const core = dash === -1 ? version : version.slice(0, dash);
  const [x = 0, y = 0, z = 0] = core.split('.').map(Number);
  if (dash === -1) return { x, y, z, stage: FINAL, n: 0 };
  const pre = version.slice(dash + 1);
  const name = pre.slice(0, pre.indexOf('.'));
  const stage = (STAGES as readonly string[]).indexOf(name);
  return {
    x,
    y,
    z,
    stage: stage === -1 ? FINAL : stage,
    n: Number(pre.slice(pre.lastIndexOf('.') + 1)),
  };
}

/**
 * npm の dist-tag。プレリリースはその段の名前（alpha・beta・rc）に出し、npm i @okeru/okeru の latest は動かさない。
 * 使う人は npm i @okeru/okeru@beta のように段を選んで入れる
 */
export function distTag(version: string): string {
  return /-(?<stage>alpha|beta|rc)\./u.exec(version)?.groups?.['stage'] ?? 'latest';
}

/** 一般公開の前に出してよい版か。0.0.x（とそのプレリリース）と、0.1.0 のプレリリースだけ（正式版の 0.1.0 は一般公開のとき） */
export function allowedBeforePublic(version: string): boolean {
  return version.startsWith('0.0.') || version.startsWith('0.1.0-');
}

/**
 * 1 つの並びの中で、前の版から次に出してよい版か（並びの選び方は allowedNext）。版を飛ばさず、戻らず、1 段だけ進むものだけを通す。
 *   正式版 x.y.z の次: x.y.(z+1)、またはそのプレリリースの .1（x.y.(z+1)-alpha.1 / -beta.1 / -rc.1）。
 *     x.(y+1).0・(x+1).0.0 とそのプレリリースの .1 も（一般公開（publicRelease）の前は allowedBeforePublic のものだけ）
 *   プレリリース x.y.z-段.N の次: 同じ段の N+1、後ろの段の .1（alpha → beta / rc、beta → rc）、正式版 x.y.z
 */
function validStep(prev: string, next: string, publicRelease: boolean): boolean {
  if (!publicRelease && !allowedBeforePublic(next)) return false;
  const p = parse(prev);
  const n = parse(next);
  if (p.stage < FINAL) {
    // プレリリースから: x.y.z は変えない
    if (n.x !== p.x || n.y !== p.y || n.z !== p.z) return false;
    if (n.stage === FINAL) return true;
    if (n.stage === p.stage && n.n === p.n + 1) return true;
    return n.stage > p.stage && n.n === FIRST;
  }
  // 正式版から: 次の x.y.z のどれかで、プレリリースなら .1 から
  if (n.stage !== FINAL && n.n !== FIRST) return false;
  if (n.x === p.x && n.y === p.y && n.z === p.z + 1) return true;
  if (n.x === p.x && n.y === p.y + 1 && n.z === 0) return true;
  return n.x === p.x + 1 && n.y === 0 && n.z === 0;
}

/** a が b より新しいか（x.y.z、段、番号の順に比べる） */
function newer(a: Parsed, b: Parsed): boolean {
  for (const key of ['x', 'y', 'z', 'stage', 'n'] as const) {
    if (a[key] !== b[key]) return a[key] > b[key];
  }
  return false;
}

/** 版の並びのうち一番新しいもの（出してよい形のものだけを見る）。1 つも無ければ undefined */
export function newest(versions: Iterable<string>): string | undefined {
  let best: string | undefined;
  for (const v of versions) {
    if (!VERSION_RE.test(v)) continue;
    if (best === undefined || newer(parse(v), parse(best))) best = v;
  }
  return best;
}

/** 出ている版のうち、その版のすぐ下のもの（リリースノートもここからの差分にする）。無ければ undefined */
export function previousOf(published: Iterable<string>, version: string): string | undefined {
  const target = parse(version);
  return newest([...published].filter((v) => newer(target, parse(v))));
}

/** 出ている版のうち一番新しい正式版 */
function newestStable(published: readonly string[]): string | undefined {
  return newest(published.filter((v) => !v.includes('-')));
}

/**
 * いま出ている版に対して、次に出してよい版か。正式版とプレリリースは別々に進める
 * （0.1.0-alpha.3 を出したあとでも、正式版の 0.0.3 を出せる。そのあとの alpha は 0.1.0-alpha.4）。
 *   正式版: 出ている正式版のどれよりも新しい（latest が戻らない）
 *   プレリリース: 出ている版のどれよりも新しい（alpha・beta・rc の dist-tag が戻らない）
 * どちらも、すぐ下の版から 1 段だけ進んでいること。まだ何も出ていなければ FIRST_VERSION だけ
 */
export function allowedNext(
  published: readonly string[],
  next: string,
  publicRelease: boolean,
): boolean {
  if (!VERSION_RE.test(next)) return false;
  if (newest(published) === undefined) return next === FIRST_VERSION;
  const floor = next.includes('-') ? newest(published) : newestStable(published);
  if (floor !== undefined && !newer(parse(next), parse(floor))) return false;
  const prev = previousOf(published, next);
  return prev !== undefined && validStep(prev, next, publicRelease);
}

/** 上げ方（patch・minor・major・alpha・beta・rc）から考えられる版。先のものから順に試す */
function candidates(published: readonly string[], how: string): string[] {
  const top = newest(published);
  if (top === undefined) return [FIRST_VERSION];
  const { x, y, z, stage, n } = parse(top);
  const wanted = (STAGES as readonly string[]).indexOf(how);
  if (wanted !== -1) {
    if (stage === FINAL)
      return [`${String(x)}.${String(y)}.${String(z + 1)}-${how}.${String(FIRST)}`];
    const number = wanted === stage ? n + 1 : FIRST;
    return [`${String(x)}.${String(y)}.${String(z)}-${how}.${String(number)}`];
  }
  const stable = parse(newestStable(published) ?? '0.0.0');
  if (how === 'major') return [`${String(stable.x + 1)}.0.0`];
  if (how === 'minor') return [`${String(stable.x)}.${String(stable.y + 1)}.0`];
  // patch: 試していたプレリリースを正式版にする。まだ出せないなら、正式版のパッチを上げる
  return [
    `${String(x)}.${String(y)}.${String(z)}`,
    `${String(stable.x)}.${String(stable.y)}.${String(stable.z + 1)}`,
  ];
}

const HOWS = new Set<string>(['patch', 'minor', 'major', ...STAGES]);

/** 上げ方か版の指定から、次に出す版を決める。出してよい版が無ければ undefined */
export function nextVersion(
  published: readonly string[],
  how: string,
  publicRelease: boolean,
): string | undefined {
  const tried = HOWS.has(how) ? candidates(published, how) : [how];
  return tried.find((v) => allowedNext(published, v, publicRelease));
}

/** a が b より古いか（a はプレリリースでもよい、b は正式版）。x.y.z を数で比べ、同じならプレリリースのほうが古い */
function olderThanRelease(a: string, b: string): boolean {
  const pa = parse(a);
  const pb = parse(b);
  for (const key of ['x', 'y', 'z'] as const) {
    if (pa[key] !== pb[key]) return pa[key] < pb[key];
  }
  return a.includes('-');
}

/**
 * version を出したあとで、version に向け直す dist-tag。
 *   正式版なら、それより古い版を指す alpha・beta・rc。npm i @okeru/okeru@beta が、もう出た正式版より古い beta を
 *     入れないようにするため。新しいプレリリース（例: 次の版の beta）を指すものは動かさない。無いものは作らない
 *   プレリリースを指す latest。npm は最初に出した版に latest を付けるので、正式版がまだ無いパッケージでは
 *     latest が最初の版（名前を取るためだけの中身の無い版も）を指したままになる。一番新しい版に寄せる
 */
export function tagsToMove(tags: Readonly<Record<string, string>>, version: string): string[] {
  const { latest } = tags;
  const stale = version.includes('-')
    ? []
    : STAGES.filter((tag) => {
        const pointed = tags[tag];
        return pointed !== undefined && olderThanRelease(pointed, version);
      });
  return [...(latest?.includes('-') === true ? ['latest'] : []), ...stale];
}
