/** A file of the kind that Apple's systems and tools read. */
export type Value = string | boolean | readonly Value[] | { readonly [name: string]: Value };
export const escaped = (text: string): string =>
  text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
function xml(value: Value): string {
  if (typeof value === 'string') return `<string>${escaped(value)}</string>`;
  if (typeof value === 'boolean') return value ? '<true/>' : '<false/>';
  if (Array.isArray(value)) return `<array>${value.map((one: Value) => xml(one)).join('')}</array>`;
  const entries = Object.entries(value);
  return `<dict>${entries.map(([name, one]) => `<key>${escaped(name)}</key>${xml(one)}`).join('')}</dict>`;
}
export const plist = (value: Value): string => `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">${xml(value)}</plist>
`;
