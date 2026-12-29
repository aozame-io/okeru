/** A page may say itself what may run in it. In the copy for a test, and while the app is being made, that has to let more in. */
const POLICY = /<meta\b[^>]*http-equiv=(["']?)content-security-policy\1[^>]*>/giu;
const CONTENT = /\bcontent=(?:"([^"]*)"|'([^']*)')/iu;

export const hasPolicy = (html: string): boolean => html.search(POLICY) !== -1;

/** `more`: what is to be allowed besides, by the name of the rule. */
export function loosened(policy: string, more: Readonly<Record<string, string>>): string {
  const rules = new Map(
    policy
      .split(';')
      .map((rule) => rule.trim().split(/\s+/u))
      .filter(([name = '']) => name !== '')
      .map(([name = '', ...values]) => [name.toLowerCase(), values]),
  );
  const usual = rules.get('default-src');
  Object.entries(more).forEach(([name, value]) => {
    const values = rules.get(name) ?? usual;
    // Without a rule, all is allowed
    if (values !== undefined) rules.set(name, [...values.filter((one) => one !== "'none'"), value]);
  });
  return [...rules].map(([name, values]) => [name, ...values].join(' ')).join('; ');
}
export const letIn = (html: string, wanted: Readonly<Record<string, string>>): string =>
  html.replaceAll(POLICY, (tag) =>
    tag.replace(CONTENT, (_, one?: string, other?: string) => {
      const text = (one ?? other ?? '').replaceAll('&#39;', "'").replaceAll('&quot;', '"');
      return `content="${loosened(text, wanted).replaceAll('"', '&quot;')}"`;
    }),
  );
