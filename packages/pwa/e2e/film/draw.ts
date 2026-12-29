/** 台本から舞台に出す、札と絵 */
const escape = (text: string): string => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;');
/** 〔〕で囲んだ所に印を付ける */
export const card = (name: string, code: string, look = ''): string =>
  `<div class="card ${look}"><header>${name}</header><pre>${escape(code).replaceAll('〔', '<mark>').replaceAll('〕', '</mark>')}</pre></div>`;

export const inline = async (file: string, type: string): Promise<string> => {
  const bytes = await Bun.file(file).bytes();
  return `data:${type};base64,${bytes.toBase64()}`;
};
