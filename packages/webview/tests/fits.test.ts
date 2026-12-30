/** Whether the build says where the Rust of the page and that of the helper do not fit. That the macros write such lines, `rustPage.ts` tries. */
import { expect, test } from 'bun:test';

import { mistakes } from '../src/fits';

const line = (is: string, name: string, takes: string[], gives = '( )'): string =>
  JSON.stringify({ is, name, takes, gives });
const type = (name: string, text: string): string => JSON.stringify({ is: 'value', name, text });

test('nothing is said where both have written the same', () => {
  const [note, other] = [type('Note', 'struct Note { }'), type('Other', 'struct Other { }')];
  const helper = [
    line('function', 'echo', ['Vec < Note >'], 'Note'),
    line('asked', 'tell', ['String']),
    note,
  ];
  const page = [
    line('asked', 'echo', ['Vec < Note >'], 'Note'),
    line('function', 'tell', ['String']),
    note,
    other,
  ];
  expect(mistakes(helper, page, 'ui')).toEqual([]);
  // The page may have what the helper asks in TypeScript, and need not call everything
  expect(mistakes(helper, [], 'ui')).toEqual([]);
});

test('it says what is not the same, as somebody would write it', () => {
  const helper = [
    line('function', 'read', ['Vec < File >'], 'HashMap < String , ( u32 , Bytes ) >'),
    line('asked', 'tell', ['String']),
  ];
  const page = [
    line('asked', 'read', ['File'], 'Bytes'),
    line('asked', 'gone', []),
    line('function', 'tell', ['u32']),
    line('function', 'ask', []),
  ];
  expect(mistakes(helper, page, 'ui')).toEqual([
    'ui calls read(File) -> Bytes, and the helper has read(Vec<File>) -> HashMap<String, (u32, Bytes)>',
    'ui calls gone() -> (), which the helper does not have',
    'the helper calls tell(String) -> (), and ui has tell(u32) -> ()',
    'ui has ask() -> () for the helper, which does not call it',
  ]);
});

test('a type that only stands in another one is looked at, too', () => {
  const all = type('All', 'struct All { notes : Vec < Note > , all : Option < Box < All > > }');
  const helper = [line('function', 'save', ['All']), all, type('Note', 'struct Note { a : u32 }')];
  const page = [line('asked', 'save', ['All']), all, type('Note', 'struct Note { b : u32 }')];
  expect(mistakes(helper, page, 'ui')).toEqual([
    'Note is not the same type in ui and in the helper. Put it into a crate that both use',
  ]);
  expect(() => mistakes(['{}'], [], 'ui')).toThrow('another version');
});
