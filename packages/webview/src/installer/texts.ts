/** What the installer for Windows says itself, and the languages that it has. All else in it is of NSIS, which knows many more. */
import { bestOf } from '../../../core/src/languages';
import type { InstallerTexts } from '../texts';

export const OWN: Readonly<Record<keyof InstallerTexts, Readonly<Record<string, string>>>> = {
  isOpen: {
    en: 'The app is open. Close it, and try again.',
    ja: 'アプリが開いています。閉じてから、もう一度お試しください。',
    'zh-Hans': '应用正在运行。请先关闭，然后重试。',
    'zh-Hant': '應用程式正在執行。請先關閉，然後再試一次。',
  },
  desktop: {
    en: 'Put a shortcut on the desktop',
    ja: 'デスクトップにショートカットを作る',
    'zh-Hans': '创建桌面快捷方式',
    'zh-Hant': '在桌面建立捷徑',
  },
  wrongFolder: {
    en: 'The app cannot be put into this folder. Choose another one.',
    ja: 'このフォルダーには入れられません。別のフォルダーを選んでください。',
    'zh-Hans': '无法安装到此文件夹。请选择其他文件夹。',
    'zh-Hant': '無法安裝到此資料夾。請選擇其他資料夾。',
  },
  forWhom: {
    en: 'Who is it for?',
    ja: 'だれが使いますか',
    'zh-Hans': '谁将使用此应用？',
    'zh-Hant': '誰會使用此應用程式？',
  },
  forWhomMore: {
    en: 'Choose who can use the app on this computer.',
    ja: 'このパソコンでアプリを使う人を選んでください。',
    'zh-Hans': '请选择此电脑上可以使用该应用的用户。',
    'zh-Hant': '請選擇此電腦上可以使用該應用程式的使用者。',
  },
  onlyMe: {
    en: 'Only for me',
    ja: '自分だけ',
    'zh-Hans': '仅限我自己',
    'zh-Hant': '僅限我自己',
  },
  everyone: {
    en: 'For everyone who uses this computer (an administrator has to allow it)',
    ja: 'このパソコンを使う全員（管理者の許可が要ります）',
    'zh-Hans': '此电脑的所有用户（需要管理员许可）',
    'zh-Hant': '此電腦的所有使用者（需要系統管理員許可）',
  },
};

/** What NSIS calls each language. English comes first: it is for all others. */
const NAMES: Readonly<Record<string, string>> = {
  en: 'English',
  ja: 'Japanese',
  'zh-Hans': 'SimpChinese',
  'zh-Hant': 'TradChinese',
  af: 'Afrikaans',
  ar: 'Arabic',
  be: 'Belarusian',
  bg: 'Bulgarian',
  bs: 'Bosnian',
  ca: 'Catalan',
  cs: 'Czech',
  cy: 'Welsh',
  da: 'Danish',
  de: 'German',
  el: 'Greek',
  es: 'Spanish',
  et: 'Estonian',
  eu: 'Basque',
  fa: 'Farsi',
  fi: 'Finnish',
  fr: 'French',
  ga: 'Irish',
  gl: 'Galician',
  he: 'Hebrew',
  hi: 'Hindi',
  hr: 'Croatian',
  hu: 'Hungarian',
  hy: 'Armenian',
  id: 'Indonesian',
  is: 'Icelandic',
  it: 'Italian',
  ka: 'Georgian',
  ko: 'Korean',
  lt: 'Lithuanian',
  lv: 'Latvian',
  mk: 'Macedonian',
  mn: 'Mongolian',
  ms: 'Malay',
  nl: 'Dutch',
  nn: 'NorwegianNynorsk',
  no: 'Norwegian',
  pl: 'Polish',
  pt: 'Portuguese',
  'pt-BR': 'PortugueseBR',
  ro: 'Romanian',
  ru: 'Russian',
  sk: 'Slovak',
  sl: 'Slovenian',
  sq: 'Albanian',
  sr: 'Serbian',
  'sr-Latn': 'SerbianLatin',
  sv: 'Swedish',
  th: 'Thai',
  tr: 'Turkish',
  uk: 'Ukrainian',
  uz: 'Uzbek',
  vi: 'Vietnamese',
};
const ALIASES: Readonly<Record<string, string>> = { nb: 'no' };

type Languages = {
  /** What NSIS calls each one, with the language itself. */
  readonly known: ReadonlyMap<string, string>;
  /** Those that NSIS does not know. */
  readonly unknown: readonly string[];
};
/** Those of okeru, and `said`: those in which the app says something. */
export function languagesFor(said: readonly string[]): Languages {
  const own = Object.keys(OWN.isOpen);
  const found = [...own, ...said].map((tag) => {
    const all = Object.keys(NAMES);
    return [tag, bestOf(all, ALIASES[new Intl.Locale(tag).language] ?? tag)] as const;
  });
  const known = found.flatMap(([tag, name]) =>
    name === undefined ? [] : [[NAMES[name] ?? '', tag] as const],
  );
  return {
    // The first one of those with the same name: each text is looked up again by it
    known: new Map(known.filter(([name], at) => known.findIndex(([one]) => one === name) === at)),
    unknown: found.flatMap(([tag, name]) => (name === undefined ? [tag] : [])),
  };
}
