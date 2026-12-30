/**
 * okeru だけの lint の決まり（.oxlintrc.json の `jsPlugins`）。外から来たデータを、必ず確かめてから使わせる。
 * 考え方と書き方は docs/DATA.md。soroe の scripts/lint/outsideData.ts と同じ決まり。
 *
 * - `outside-data/read-with-model`: `JSON.parse`・`.json()` を直に呼ばない。`packages/core/src/model/read.ts` の関数を使う
 * - `outside-data/named-values`: Valibot の `string`・`number` を直に使わない。`packages/core/src/model/text.ts` の `text`・`amount` で、
 *   ブランドと最小・最大を付ける
 */
type Node = {
  type: string;
  name?: string;
  computed?: boolean;
  callee?: Node;
  object?: Node;
  property?: Node;
  imported?: Node;
  source?: { value?: unknown };
  specifiers?: Node[];
  arguments?: Node[];
};
type Context = { report: (problem: { node: Node; message: string }) => void };
type Rule = { create: (context: Context) => Record<string, (node: Node) => void> };

/** `a.b.json` → `['a', 'b', 'json']`。名前で書かれていない所は空文字 */
function path(node: Node | undefined): string[] {
  if (node?.type === 'MemberExpression')
    return [...path(node.object), node.computed === true ? '' : (node.property?.name ?? '')];
  return [node?.name ?? ''];
}

const readWithModel: Rule = {
  create: (context) => ({
    CallExpression(node) {
      const names = path(node.callee);
      // `Response.json(body)` は作る側。引数の無い `answer.json()` だけが読む側
      const reads =
        names.length > 1 && names.at(-1) === 'json' && (node.arguments ?? []).length === 0;
      if (reads || names.join('.') === 'JSON.parse')
        context.report({
          node,
          message:
            '外から来たデータは、確かめてから使う。`packages/core/src/model/read.ts` の readJson・read を使う（docs/DATA.md）',
        });
    },
  }),
};

const namedValues: Rule = {
  create: (context) => ({
    ImportDeclaration(node) {
      if (node.source?.value !== 'valibot') return;
      node.specifiers
        ?.filter(({ imported }) => imported?.name === 'string' || imported?.name === 'number')
        .forEach((specifier) => {
          context.report({
            node: specifier,
            message:
              '文字列と数には、ブランドと最小・最大を付ける。`packages/core/src/model/text.ts` の text・amount を使う。決まった値なら literal か picklist（docs/DATA.md）',
          });
        });
    },
  }),
};

export default {
  meta: { name: 'outside-data' },
  rules: { 'read-with-model': readWithModel, 'named-values': namedValues },
};
