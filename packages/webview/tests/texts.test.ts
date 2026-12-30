/** Who reads which text, and what of the settings is wrong. */
import { expect, spyOn, test } from 'bun:test';

import { bestOf, textFor } from '../../core/src/languages';
import { usualOf } from '../../core/src/model/localized';
import { withoutReason } from '../src/macApp';
import { tellOfMissing } from '../src/missing';
import { configOf, packSettings } from '../src/model/options';
import cases from './languages.json';

test('each person gets the language that they read best', () => {
  cases.forEach(({ tags, wanted, best }) => {
    expect([tags, wanted, bestOf(tags, wanted) ?? null]).toEqual([tags, wanted, best]);
  });
});

test('what the app says goes before what okeru says, and English is for all others', () => {
  const own = { en: 'Close', ja: '閉じる', 'zh-Hans': '关闭', 'zh-Hant': '關閉' };
  const say = (given: Parameters<typeof textFor>[0], wanted: string): string =>
    textFor(given, own, wanted);
  expect(say(undefined, 'ja-JP')).toBe('閉じる');
  expect(say(undefined, 'ko')).toBe('Close');
  expect(say('Bye', 'ja')).toBe('Bye');
  expect(say({ ko: '닫기' }, 'ko-KR')).toBe('닫기');
  expect(say({ ko: '닫기' }, 'ja')).toBe('閉じる');
  expect(say({ ko: '닫기' }, 'fr')).toBe('Close');
  expect(say({ en: 'Leave' }, 'fr')).toBe('Leave');
  // It is for all who write so, and not only for those of Taiwan
  expect(say({ 'zh-TW': '離開' }, 'zh-HK')).toBe('離開');
  expect(say({ 'zh-TW': '離開' }, 'zh-CN')).toBe('关闭');
  expect(usualOf({ ja: 'メモ', en: 'Notes' })).toBe('Notes');
  expect(usualOf({ ja: 'メモ', ko: '메모' })).toBe('メモ');
});

test('what the person is asked about needs a reason, and the rest may be true', () => {
  const { allow } = packSettings({
    page: 'dist',
    outdir: 'app',
    id: 'io.example.notes',
    allow: { camera: true, microphone: '', network: 'To print', notifications: true },
  });
  expect(withoutReason(allow)).toEqual(['camera', 'microphone']);
  expect(configOf({ allow: { camera: false } })).toHaveProperty('wrong');
  expect(configOf({ allow: { camera: {} } })).toHaveProperty(
    'wrong',
    expect.stringContaining('it needs a text'),
  );
});

test('a text in the wrong place, or one that is not there, is told', () => {
  const wrong = (texts: object): string => {
    const found = configOf({ texts });
    return 'wrong' in found ? found.wrong : '';
  };
  expect(wrong({ close: { ja: 'とじる' }, installer: { onlyMe: 'Me' } })).toBe('');
  expect(wrong({ clos: 'x' })).toContain('there is no such option');
  expect(wrong({ addToDock: 'x' })).toContain('startPwa({ texts })');
  expect(wrong({ close: {} })).toContain('it needs a text');
  expect(wrong({ close: { 'not a language!': 'x' } })).not.toBe('');
});

test('a language that has only half of a question is told', () => {
  const warned = spyOn(console, 'warn').mockImplementation(() => {});
  tellOfMissing({ unsaved: { ja: 'まだです' }, close: { 'zh-HK': '關' } });
  expect(warned).not.toHaveBeenCalled();
  tellOfMissing({ unsaved: { ko: '저장하지 않았습니다' }, close: 'x' });
  expect(warned.mock.calls.join('\n')).toContain('`texts` has no cancel for ko');
  warned.mockRestore();
});
