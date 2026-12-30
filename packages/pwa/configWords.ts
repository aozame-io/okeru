/** Takes what the types of the options say in their comments, and puts it beside the same options in a JSON Schema. */
import { dirname, join } from 'node:path';

import type { JsonSchema } from '@valibot/to-json-schema';
import {
  type Comment,
  parse,
  type Statement,
  type TSPropertySignature,
  type TSType,
} from 'oxc-parser';

type File = {
  path: string;
  text: string;
  comments: readonly Comment[];
  /** Each type by its name, or the file that it comes from. */
  types: ReadonlyMap<string, TSType | string>;
};
/** A type, and the file whose names it uses. */
type Placed = { type: TSType; file: File };

const files = new Map<string, Promise<File>>();
function fileAt(path: string): Promise<File> {
  const read = files.get(path) ?? parsed(path);
  files.set(path, read);
  return read;
}
async function parsed(path: string): Promise<File> {
  const text = await Bun.file(path).text();
  const { program, comments } = await parse(path, text);
  const typesIn = (statement: Statement): (readonly [string, TSType | string])[] => {
    if (statement.type === 'ImportDeclaration' && statement.source.value.startsWith('.')) {
      const from = join(dirname(path), `${statement.source.value}.ts`);
      return statement.specifiers.map(({ local }) => [local.name, from]);
    }
    const declared =
      statement.type === 'ExportNamedDeclaration' ? statement.declaration : statement;
    return declared?.type === 'TSTypeAliasDeclaration'
      ? [[declared.id.name, declared.typeAnnotation]]
      : [];
  };
  return { path, text, comments, types: new Map(program.body.flatMap((one) => typesIn(one))) };
}

async function allOf(types: readonly Placed[]): Promise<Placed[]> {
  const parts = await Promise.all(types.map((one) => partsOf(one)));
  return parts.flat();
}
/** What a type is made of, once the names in it are followed. */
async function partsOf({ type, file }: Placed): Promise<Placed[]> {
  const all = (types: readonly TSType[], from = file): Promise<Placed[]> =>
    allOf(types.map((one) => ({ type: one, file: from })));
  if (type.type === 'TSUnionType' || type.type === 'TSIntersectionType') return all(type.types);
  if (type.type === 'TSParenthesizedType' || type.type === 'TSTypeOperator')
    return all([type.typeAnnotation]);
  if (type.type !== 'TSTypeReference' || type.typeName.type !== 'Identifier')
    return [{ type, file }];
  const { name } = type.typeName;
  const [first] = type.typeArguments?.params ?? [];
  if (first !== undefined && ['Partial', 'Readonly', 'Omit', 'Pick'].includes(name))
    return all([first]);
  const found = file.types.get(name);
  if (found === undefined) return [{ type, file }];
  if (typeof found !== 'string') return all([found]);
  const from = await fileAt(found);
  const there = from.types.get(name);
  return typeof there === 'object' ? all([there], from) : [];
}

function wordsAbove({ start }: TSPropertySignature, { text, comments }: File): string | undefined {
  const above = comments.find(({ end }) => end <= start && text.slice(end, start).trim() === '');
  return above?.value
    .replace(/^\*/u, '')
    .replaceAll(/\s*\n\s*\*?\s*/gu, ' ')
    .trim();
}

type Definition = NonNullable<JsonSchema['additionalProperties']>;
const isSchema = (value: Definition | Definition[] | undefined): value is JsonSchema =>
  typeof value === 'object' && !Array.isArray(value);

async function filled(schema: JsonSchema, types: readonly Placed[]): Promise<JsonSchema> {
  const parts = await allOf(types);
  const inside = (pick: (type: TSType) => TSType | undefined): Placed[] =>
    parts.flatMap(({ type, file }) => {
      const found = pick(type);
      return found === undefined ? [] : [{ type: found, file }];
    });
  const members = parts.flatMap(({ type, file }) =>
    type.type === 'TSTypeLiteral'
      ? type.members.flatMap((member) =>
          member.type === 'TSPropertySignature' && member.key.type === 'Identifier'
            ? [{ name: member.key.name, member, file }]
            : [],
        )
      : [],
  );
  const property = async (name: string, own: JsonSchema): Promise<JsonSchema> => {
    const same = members.filter((one) => one.name === name);
    const description = same.map(({ member, file }) => wordsAbove(member, file)).find(Boolean);
    const next = same.flatMap(({ member, file }) => {
      const type = member.typeAnnotation?.typeAnnotation;
      return type === undefined ? [] : [{ type, file }];
    });
    return { ...(description === undefined ? {} : { description }), ...(await filled(own, next)) };
  };
  const { properties = {}, items, anyOf = [], additionalProperties: each } = schema;
  const next: JsonSchema = { ...schema };
  if (schema.properties !== undefined) {
    const named = Object.entries(properties).map(
      async ([name, own]) => [name, isSchema(own) ? await property(name, own) : own] as const,
    );
    next.properties = Object.fromEntries(await Promise.all(named));
  }
  if (isSchema(items)) {
    const own = inside((type) => (type.type === 'TSArrayType' ? type.elementType : undefined));
    next.items = await filled(items, own);
  }
  if (isSchema(each)) {
    // The second of `Record<string, …>`
    const own = inside((type) =>
      type.type === 'TSTypeReference' ? type.typeArguments?.params[1] : undefined,
    );
    next.additionalProperties = await filled(each, own);
  }
  if (schema.anyOf !== undefined)
    next.anyOf = await Promise.all(anyOf.filter(isSchema).map((one) => filled(one, types)));
  return next;
}

/** The words of `Config` in `src/config.ts`, and of all that it leads to. */
export async function wordsOf(schema: JsonSchema): Promise<JsonSchema> {
  const file = await fileAt(join(import.meta.dir, 'src/config.ts'));
  const config = file.types.get('Config');
  if (typeof config !== 'object') throw new Error('there is no type Config');
  return filled(schema, [{ type: config, file }]);
}
