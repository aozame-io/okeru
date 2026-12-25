import { describe, expect, test } from 'bun:test';

import {
  allowedBeforePublic,
  allowedNext,
  distTag,
  newest,
  nextVersion,
  parse,
  previousOf,
  tagsToMove,
  VERSION_RE,
} from '../scripts/releaseVersion';

describe('VERSION_RE', () => {
  test.each(['0.0.1', '1.20.300', '0.0.2-alpha.0', '0.0.2-beta.12', '0.0.2-rc.3'])(
    '%s は出せる形',
    (v) => {
      expect(VERSION_RE.test(v)).toBe(true);
    },
  );
  test.each(['0.0', '0.0.1-next.0', '0.0.1-beta', 'v0.0.1', '0.0.1-beta.0.1'])(
    '%s は出せない形',
    (v) => {
      expect(VERSION_RE.test(v)).toBe(false);
    },
  );
});

test('parse は段を alpha=0・beta=1・rc=2・正式版=3 にする', () => {
  expect(parse('1.2.3')).toEqual({ x: 1, y: 2, z: 3, stage: 3, n: 0 });
  expect(parse('1.2.3-alpha.4')).toEqual({ x: 1, y: 2, z: 3, stage: 0, n: 4 });
  expect(parse('1.2.3-beta.0')).toEqual({ x: 1, y: 2, z: 3, stage: 1, n: 0 });
  expect(parse('1.2.3-rc.7')).toEqual({ x: 1, y: 2, z: 3, stage: 2, n: 7 });
  expect(parse('1.2.3-next.1').stage).toBe(3);
});

test('distTag はプレリリースの段の名前、正式版は latest', () => {
  expect(distTag('0.0.2')).toBe('latest');
  expect(distTag('0.0.2-alpha.0')).toBe('alpha');
  expect(distTag('0.0.2-beta.3')).toBe('beta');
  expect(distTag('0.0.2-rc.1')).toBe('rc');
});

test('allowedBeforePublic は 0.0.x と 0.1.0 のプレリリースだけ', () => {
  ['0.0.3', '0.0.3-beta.1', '0.1.0-alpha.1', '0.1.0-rc.2'].forEach((v) => {
    expect(allowedBeforePublic(v)).toBe(true);
  });
  ['0.1.0', '0.1.1-alpha.1', '0.2.0-alpha.1', '1.0.0'].forEach((v) => {
    expect(allowedBeforePublic(v)).toBe(false);
  });
});

describe('allowedNext（出ている版が 1 つ）', () => {
  test.each([
    ['0.0.1', '0.0.2'],
    ['0.0.1', '0.0.2-alpha.1'],
    ['0.0.1', '0.0.2-beta.1'],
    ['0.0.1', '0.0.2-rc.1'],
    ['0.0.2', '0.1.0-alpha.1'],
    ['0.1.0-alpha.1', '0.1.0-alpha.2'],
    ['0.1.0-alpha.2', '0.1.0-beta.1'],
    ['0.0.2-beta.1', '0.0.2-beta.2'],
    ['0.0.2-alpha.3', '0.0.2-beta.1'],
    ['0.0.2-alpha.3', '0.0.2-rc.1'],
    ['0.0.2-beta.1', '0.0.2-rc.1'],
    ['0.0.2-rc.2', '0.0.2'],
  ])('%s → %s は通す', (prev, next) => {
    expect(allowedNext([prev], next, false)).toBe(true);
  });
  test.each([
    ['0.0.1', '0.0.3'],
    ['0.0.1', '0.0.1'],
    ['0.0.2', '0.0.1'],
    ['0.0.1', '0.0.2-beta.0'],
    ['0.0.1', '0.0.2-beta.2'],
    ['0.0.1', '0.1.0'],
    ['0.0.1', '1.0.0'],
    ['0.0.2', '0.1.0-alpha.2'],
    ['0.0.2', '0.2.0-alpha.1'],
    ['0.0.2', '1.0.0-alpha.1'],
    ['0.1.0-rc.1', '0.1.0'],
    ['0.1.0-alpha.1', '0.0.3'],
    ['0.0.2-beta.1', '0.0.2-beta.3'],
    ['0.0.2-beta.1', '0.0.2-alpha.2'],
    ['0.0.2-beta.1', '0.0.2-rc.2'],
    ['0.0.2-beta.1', '0.0.3'],
    ['0.0.2-beta.1', '0.0.3-beta.1'],
  ])('%s → %s は落とす', (prev, next) => {
    expect(allowedNext([prev], next, false)).toBe(false);
  });
  test('一般公開のあとは minor・major と、そのプレリリースの .1 も通す', () => {
    expect(allowedNext(['0.1.0-rc.1'], '0.1.0', true)).toBe(true);
    expect(allowedNext(['0.1.4'], '0.2.0', true)).toBe(true);
    expect(allowedNext(['0.1.4'], '1.0.0', true)).toBe(true);
    expect(allowedNext(['0.1.4'], '1.0.0-rc.1', true)).toBe(true);
    expect(allowedNext(['0.1.4'], '0.2.1', true)).toBe(false);
    expect(allowedNext(['0.1.4'], '1.0.0-rc.2', true)).toBe(false);
    expect(allowedNext(['0.1.4'], '2.0.0', true)).toBe(false);
  });
});

describe('allowedNext（正式版とプレリリースが両方出ている）', () => {
  const alpha = ['0.0.1', '0.0.2', '0.1.0-alpha.1', '0.1.0-alpha.2', '0.1.0-alpha.3'];
  test.each([
    [alpha, '0.0.3'],
    [alpha, '0.1.0-alpha.4'],
    [alpha, '0.1.0-beta.1'],
    [[...alpha, '0.0.3'], '0.0.4'],
    [[...alpha, '0.0.3'], '0.1.0-alpha.4'],
    [[...alpha, '0.0.3'], '0.1.0-rc.1'],
    [[], '0.1.0-alpha.1'],
    [['0.0.0-placeholder.0', '0.0.0-stage'], '0.1.0-alpha.1'],
  ])('%j → %s は通す', (published, next) => {
    expect(allowedNext(published, next, false)).toBe(true);
  });
  test.each([
    [alpha, '0.0.2'],
    [alpha, '0.0.4'],
    [alpha, '0.1.0-alpha.3'],
    [alpha, '0.1.0-alpha.5'],
    [alpha, '0.1.0'],
    // alpha の dist-tag が 0.1.0-alpha.3 から戻ってしまう
    [alpha, '0.0.3-alpha.1'],
    [[...alpha, '0.1.0-beta.1'], '0.1.0-alpha.4'],
    [[...alpha, '0.0.3'], '0.0.3'],
    [[], '0.0.1'],
    [[], '0.1.0-alpha.2'],
  ])('%j → %s は落とす', (published, next) => {
    expect(allowedNext(published, next, false)).toBe(false);
  });
  test('一般公開のあとに 0.1.0 を出したら、0.0.x には戻れない', () => {
    expect(allowedNext([...alpha, '0.0.3'], '0.1.0', true)).toBe(true);
    expect(allowedNext([...alpha, '0.0.3', '0.1.0'], '0.0.4', true)).toBe(false);
  });
});

describe('nextVersion', () => {
  const alpha = ['0.0.1', '0.0.2', '0.1.0-alpha.3'];
  test.each([
    [['0.0.2'], 'patch', '0.0.3'],
    [['0.0.2'], 'alpha', '0.0.3-alpha.1'],
    [['0.0.2', '0.0.3-rc.1'], 'patch', '0.0.3'],
    [alpha, 'patch', '0.0.3'],
    [alpha, 'alpha', '0.1.0-alpha.4'],
    [alpha, 'beta', '0.1.0-beta.1'],
    [[...alpha, '0.0.3'], 'alpha', '0.1.0-alpha.4'],
    [[...alpha, '0.0.3'], 'patch', '0.0.4'],
    [alpha, '0.0.3', '0.0.3'],
    [alpha, '0.0.4', undefined],
    [alpha, 'minor', undefined],
    [[...alpha, '0.1.0-beta.1'], 'alpha', undefined],
    [alpha, 'next', undefined],
    [[], 'patch', '0.1.0-alpha.1'],
  ])('%j を %s で上げると %s', (published, how, next) => {
    expect(nextVersion(published, how, false)).toBe(next);
  });
  test('一般公開のあとは、patch・minor が 0.1.0 を正式版にし、major・minor も上がる', () => {
    expect(nextVersion([...alpha, '0.0.3'], 'patch', true)).toBe('0.1.0');
    expect(nextVersion([...alpha, '0.0.3'], 'minor', true)).toBe('0.1.0');
    expect(nextVersion(['0.1.4'], 'minor', true)).toBe('0.2.0');
    expect(nextVersion(['0.1.4'], 'major', true)).toBe('1.0.0');
  });
});

test('previousOf はすぐ下の版（ノートの始まり）', () => {
  const published = ['0.0.2', '0.1.0-alpha.3', '0.0.3'];
  expect(previousOf(published, '0.0.3')).toBe('0.0.2');
  expect(previousOf(published, '0.1.0-alpha.4')).toBe('0.1.0-alpha.3');
  expect(previousOf(['0.0.0-stage'], '0.0.1')).toBeUndefined();
});

test('newest は出してよい形の版のうち一番新しいもの', () => {
  expect(newest([])).toBeUndefined();
  expect(newest(['0.0.1-next.0'])).toBeUndefined();
  expect(newest(['0.0.1', '0.0.2-beta.0', '0.0.2-alpha.5'])).toBe('0.0.2-beta.0');
  expect(newest(['0.0.2-rc.0', '0.0.2', '0.0.1'])).toBe('0.0.2');
  expect(newest(['0.0.10', '0.0.9', '0.1.0-alpha.0'])).toBe('0.1.0-alpha.0');
  expect(newest(['0.0.2-beta.2', '0.0.2-beta.10'])).toBe('0.0.2-beta.10');
});

describe('tagsToMove', () => {
  test.each([
    ['もう出た正式版より古い beta', { latest: '0.0.2', beta: '0.0.2-beta.3' }, '0.0.2', ['beta']],
    ['x.y.z は数で比べる', { latest: '0.0.10', alpha: '0.0.9', rc: '0.0.10' }, '0.0.10', ['alpha']],
    ['次の版のプレリリースは動かさない', { latest: '0.0.3', alpha: '0.1.0-alpha.3' }, '0.0.3', []],
    [
      'プレリリースを出したとき',
      { latest: '0.0.3', alpha: '0.1.0-alpha.4', beta: '0.0.2-beta.1' },
      '0.1.0-alpha.4',
      [],
    ],
    [
      '正式版が無いうちは latest も寄せる',
      { latest: '0.1.0-alpha.4', alpha: '0.1.0-alpha.5' },
      '0.1.0-alpha.5',
      ['latest'],
    ],
    [
      '名前を取るだけの版を指す latest',
      { latest: '0.0.0-placeholder.0', alpha: '0.1.0-alpha.4' },
      '0.1.0-alpha.4',
      ['latest'],
    ],
  ])('%s', (_, tags, version, moved) => {
    expect(tagsToMove(tags, version)).toEqual(moved);
  });
});
