/** ガイドの Markdown から、載せているコードを取り出す */
export type Code = { language: string; code: string };

export const codeIn = (text: string): Code[] =>
  Array.from(
    text.matchAll(/^(?<quote>(?:> )?)```(?<language>\w+)\n(?<code>.*?)^\k<quote>```$/gmsu),
    ({ groups = {} }) => ({
      language: groups['language'] ?? '',
      code: (groups['code'] ?? '').replaceAll(/^> ?/gmu, ''),
    }),
  );
