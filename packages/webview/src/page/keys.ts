/** Whether these are the keys that are pressed. They are written as for the systems: `CmdOrCtrl+Shift+N`. Where the menu does not hear them. */
type Pressed = Pick<KeyboardEvent, 'altKey' | 'code' | 'ctrlKey' | 'key' | 'metaKey' | 'shiftKey'>;
const CONTROL = /^(?:cmdorctrl|cmdorcontrol|commandorcontrol|commandorctrl|control|ctrl)$/u;

export function isPressed(keys: string, event: Pressed): boolean {
  const parts = keys.toLowerCase().split('+');
  const last = parts.pop() ?? '';
  const has = (names: RegExp): boolean => parts.some((part) => names.test(part));
  const code = event.code.toLowerCase();
  return (
    has(CONTROL) === event.ctrlKey &&
    has(/^(?:alt|option)$/u) === event.altKey &&
    has(/^shift$/u) === event.shiftKey &&
    has(/^(?:cmd|command|super|meta)$/u) === event.metaKey &&
    [event.key.toLowerCase(), code, code.replace(/^(?:key|digit|arrow)/u, '')].includes(last)
  );
}
