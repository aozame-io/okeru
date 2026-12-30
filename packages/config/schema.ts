/**
 * Writes what `okeru.config.toml` may say, as a JSON Schema for the editor. It is made of the models that check the file when it is
 * read, so the two cannot differ. The words are those of the types in `src/options.ts`, which the editor shows for `okeru.config.ts`.
 */
import { join } from 'node:path';

import { type JsonSchema, toJsonSchema } from '@valibot/to-json-schema';
import { type GenericSchema, object } from 'valibot';

import { manifest } from '../core/src/model/manifest';
import type { Part } from '../core/src/model/parts';
import { Wasm } from '../core/src/model/rust';
import { Config as Mobile } from '../mobile/src/model/options';
import { Settings } from '../pwa/src/build/model/options';
import { Config as Webview } from '../webview/src/model/options';
import { wordsOf } from './words';

/** What these say cannot be put into a schema. It is said when the file is read. */
const UNSAID = ['brand', 'check', 'readonly', 'transform'];
const isObject = (value: unknown): value is object => typeof value === 'object' && value !== null;

/** Fails for a model that the editor could not be told of, so that nobody adds one without knowing. */
function told(model: GenericSchema): JsonSchema {
  const {
    $schema: _version,
    $defs = {},
    ...schema
  } = toJsonSchema(model, {
    target: 'draft-07',
    typeMode: 'input',
    errorMode: 'throw',
    ignoreActions: UNSAID,
    overrideSchema({ valibotSchema: now, jsonSchema }) {
      if ('forms' in now && Array.isArray(now.forms))
        return { anyOf: now.forms.map((form: GenericSchema) => told(form)) };
      if (now.type === 'object') return { ...jsonSchema, additionalProperties: false };
      // The names are known, so the editor can offer them
      if (now.type === 'record' && isObject(jsonSchema.propertyNames)) {
        const { propertyNames, additionalProperties: each = {}, ...rest } = jsonSchema;
        if (!('enum' in propertyNames) || propertyNames.enum === undefined) return undefined;
        const names = propertyNames.enum
          .filter((name) => typeof name === 'string')
          .map((name) => [name, each] as const);
        return { ...rest, properties: Object.fromEntries(names), additionalProperties: false };
      }
      return undefined;
    },
    overrideAction({ valibotAction: action, jsonSchema }) {
      if (
        action.type === 'regex' &&
        'requirement' in action &&
        action.requirement instanceof RegExp
      )
        return withPattern(jsonSchema, action.requirement);
      if (action.type !== 'metadata' || !('metadata' in action)) return undefined;
      const { metadata } = action;
      const isWhole = isObject(metadata) && 'whole' in metadata && metadata.whole === true;
      const { whole: _whole, ...rest }: JsonSchema & { whole?: unknown } = jsonSchema;
      return isWhole ? { ...rest, type: 'integer' } : rest;
    },
  });
  // A model of two forms leaves references behind. They would lead nowhere once this is a part of the whole
  const whole = (_name: string, value: unknown): unknown =>
    isObject(value) && '$ref' in value && typeof value.$ref === 'string'
      ? $defs[value.$ref.replace('#/$defs/', '')]
      : value;
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion, outside-data/read-with-model -- it was made just above
  return JSON.parse(JSON.stringify(schema, whole)) as JsonSchema;
}
/** The first one is there already. A schema has room for one, so more go beside it. */
function withPattern(before: JsonSchema, { source, flags }: RegExp): JsonSchema {
  if (flags !== 'u') throw new Error(`/${source}/${flags} cannot be put into a schema`);
  return before.pattern === source
    ? before
    : { ...before, allOf: [...(before.allOf ?? []), { pattern: source }] };
}

/** The manifest is checked part by part. Names that okeru does not know are allowed: a newer browser may. */
function toldOf({ form }: Part): JsonSchema {
  if ('model' in form) return told(form.model);
  if ('list' in form) return { type: 'array', items: toldOf(form.list) };
  if ('either' in form) return { anyOf: form.either.map((part) => toldOf(part)) };
  return {
    type: 'object',
    properties: Object.fromEntries(
      Object.entries(form.parts).map(([name, part]) => [name, toldOf(part)]),
    ),
    ...(form.needs.length === 0 ? {} : { required: [...form.needs] }),
  };
}

/** Both parts take the same manifest. */
const withManifest = (part: JsonSchema): JsonSchema => ({
  ...part,
  properties: { ...part.properties, manifest: toldOf(manifest) },
});

export async function configSchema(): Promise<JsonSchema> {
  // No function can be written in TOML
  const { leaveOut: _leaveOut, ...entries } = Settings.entries;
  // It is only there to say that it is gone
  const { mac: _mac, ...webview } = Webview.entries;
  const parts = {
    wasm: told(Wasm),
    pwa: withManifest(told(object(entries))),
    webview: withManifest(told(object(webview))),
    mobile: told(Mobile),
  };
  return {
    $schema: 'http://json-schema.org/draft-07/schema#',
    title: 'okeru.config.toml',
    ...(await wordsOf({ type: 'object', properties: parts, additionalProperties: false })),
  };
}

/** Every package has it, as every one has `defineConfig()`, so that one of them is enough. */
export async function writeConfigSchema(folder: string): Promise<void> {
  await Bun.write(join(folder, 'config.schema.json'), JSON.stringify(await configSchema()));
}
